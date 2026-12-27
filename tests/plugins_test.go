package tests

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"testing"
)

var expectedPlugins = []string{
	"anysearch",
	"brightdata",
	"cloudflare",
	"deepseek",
	"exa",
	"firecrawl",
	"jina",
	"parallel",
	"scraperapi",
	"scrapingbee",
	"serper",
	"spider",
	"tavily",
	"you",
	"zhipu",
	"zyte",
}

func TestAllOfficialFetchPluginsValid(t *testing.T) {
	root := filepath.Join("..")
	entries, err := os.ReadDir(filepath.Join(root, "plugins"))
	if err != nil {
		t.Fatalf("read plugins dir failed: %v", err)
	}
	var found []string
	for _, e := range entries {
		if e.IsDir() {
			found = append(found, e.Name())
		}
	}
	sort.Strings(found)
	if len(found) != len(expectedPlugins) {
		t.Fatalf("expected %d plugins %v, found %d %v", len(expectedPlugins), expectedPlugins, len(found), found)
	}
	for i, id := range expectedPlugins {
		if found[i] != id {
			t.Fatalf("plugin mismatch at %d: got %q want %q", i, found[i], id)
		}
	}

	cmd := exec.Command("go", "run", "./cmd/plugin-pack", "validate", "--root", ".")
	cmd.Dir = root
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("plugin-pack validate failed: %v\n%s", err, string(out))
	}
}

func TestDeterministicPackAndRegistryIndexIntegrity(t *testing.T) {
	root := filepath.Join("..")
	outA := filepath.Join(t.TempDir(), "pack-a")
	outB := filepath.Join(t.TempDir(), "pack-b")
	idxPath := filepath.Join(t.TempDir(), "index.json")

	cmdA := exec.Command("go", "run", "./cmd/plugin-pack", "build-index", "--root", ".", "--out", outA, "--index", idxPath, "--url-template", "{file}")
	cmdA.Dir = root
	if out, err := cmdA.CombinedOutput(); err != nil {
		t.Fatalf("first build-index failed: %v\n%s", err, string(out))
	}

	cmdB := exec.Command("go", "run", "./cmd/plugin-pack", "pack", "--root", ".", "--out", outB)
	cmdB.Dir = root
	if out, err := cmdB.CombinedOutput(); err != nil {
		t.Fatalf("second pack failed: %v\n%s", err, string(out))
	}

	filesA, err := os.ReadDir(outA)
	if err != nil {
		t.Fatal(err)
	}
	if len(filesA) != len(expectedPlugins) {
		t.Fatalf("expected %d zip archives, got %d", len(expectedPlugins), len(filesA))
	}
	for _, f := range filesA {
		rawA, err := os.ReadFile(filepath.Join(outA, f.Name()))
		if err != nil {
			t.Fatal(err)
		}
		rawB, err := os.ReadFile(filepath.Join(outB, f.Name()))
		if err != nil {
			t.Fatalf("missing archive %s in second build: %v", f.Name(), err)
		}
		sumA := sha256.Sum256(rawA)
		sumB := sha256.Sum256(rawB)
		if hex.EncodeToString(sumA[:]) != hex.EncodeToString(sumB[:]) {
			t.Fatalf("non-deterministic archive %s: %x != %x", f.Name(), sumA, sumB)
		}
		zr, err := zip.NewReader(bytes.NewReader(rawA), int64(len(rawA)))
		if err != nil {
			t.Fatalf("open zip %s failed: %v", f.Name(), err)
		}
		hasGuide := false
		for _, zf := range zr.File {
			if zf.Name == "guide.md" {
				hasGuide = true
				break
			}
		}
		if !hasGuide {
			t.Fatalf("packed plugin archive %s missing bundled guide.md", f.Name())
		}
	}

	rawIdx, err := os.ReadFile(idxPath)
	if err != nil {
		t.Fatal(err)
	}
	var parsed struct {
		SchemaVersion int `json:"schemaVersion"`
		Plugins       []struct {
			ID            string `json:"id"`
			LatestVersion string `json:"latestVersion"`
		} `json:"plugins"`
	}
	if err := json.Unmarshal(rawIdx, &parsed); err != nil {
		t.Fatalf("invalid generated index JSON: %v", err)
	}
	if parsed.SchemaVersion != 1 || len(parsed.Plugins) != len(expectedPlugins) {
		t.Fatalf("expected %d plugins in generated index, got %+v", len(expectedPlugins), parsed)
	}
}

func TestKeyProviderWireContracts(t *testing.T) {
	assertJSONField := func(pluginID, pathKey string) map[string]any {
		raw, err := os.ReadFile(filepath.Join("..", "plugins", pluginID, "spec.json"))
		if err != nil {
			t.Fatalf("read %s spec.json failed: %v", pluginID, err)
		}
		var doc map[string]any
		if err := json.Unmarshal(raw, &doc); err != nil {
			t.Fatalf("unmarshal %s spec.json failed: %v", pluginID, err)
		}
		if pathKey != "" && doc["baseUrl"] != pathKey {
			t.Fatalf("%s baseUrl = %v, want %q", pluginID, doc["baseUrl"], pathKey)
		}
		return doc
	}

	ds := assertJSONField("deepseek", "https://api.deepseek.com")
	ops := ds["operations"].(map[string]any)
	fetchOp := ops["fetch"].(map[string]any)
	if fetchOp["path"] != "/v1/tools/fetch" {
		t.Fatalf("deepseek fetch path = %v, want /v1/tools/fetch", fetchOp["path"])
	}

	zyte := assertJSONField("zyte", "https://api.zyte.com")
	zyteOp := zyte["operations"].(map[string]any)["fetch"].(map[string]any)
	if zyteOp["authBasicUser"] != true {
		t.Fatalf("zyte must enable authBasicUser=true")
	}

	tavily := assertJSONField("tavily", "https://api.tavily.com")
	if _, ok := tavily["operations"].(map[string]any)["batch"]; !ok {
		t.Fatal("tavily must declare native batch operation")
	}
}
