package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestValidatePluginDir_RejectsInvalidSemver(t *testing.T) {
	cases := []string{"", "1.0", "v1.0.0", "01.0.0", "1.0.0-beta.1", "1.2.3.4"}
	for _, badVer := range cases {
		dir := filepath.Join(t.TempDir(), "demo")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		manifest := map[string]any{
			"protocolVersion": 1,
			"id":              "demo",
			"name":            "Demo",
			"description":     "Demo plugin",
			"version":         badVer,
			"kind":            "declarative",
			"capabilities":    []string{"fetch"},
			"modes":           []string{"markdown"},
			"limits":          map[string]int{"maxBatchUrls": 1},
			"guide":           "guide.md",
		}
		mBytes, _ := json.Marshal(manifest)
		if err := os.WriteFile(filepath.Join(dir, "manifest.json"), mBytes, 0o644); err != nil {
			t.Fatal(err)
		}
		specBytes := []byte(`{"baseUrl":"https://api.example.com","operations":{"fetch":{"method":"POST","path":"/v1","bodyTemplate":{"url":"{url}"},"response":{"extractContentPath":["content"]}}}}`)
		if err := os.WriteFile(filepath.Join(dir, "spec.json"), specBytes, 0o644); err != nil {
			t.Fatal(err)
		}
		guideText := "## 一、定位与适用场景\nok\n## 二、支持参数与专属选项\nok\n## 三、配额、计费与避坑要点\nok\n## 四、常用调用示例\nok\n"
		if err := os.WriteFile(filepath.Join(dir, "guide.md"), []byte(guideText), 0o644); err != nil {
			t.Fatal(err)
		}

		if err := validatePluginDir(dir); err == nil {
			t.Fatalf("validatePluginDir must reject non-strict semver %q", badVer)
		}
	}
}

func TestEmitSpecs_AllPluginsExternalZeroPollution(t *testing.T) {
	repoRoot := filepath.Join("..", "..")
	tmp := t.TempDir()
	outDir := filepath.Join(tmp, "dist")
	specsDir := filepath.Join(tmp, "specs")

	err := cmdEmitSpecs([]string{
		"--root", repoRoot,
		"--out", outDir,
		"--specs-dir", specsDir,
	})
	if err != nil {
		t.Fatalf("cmdEmitSpecs failed: %v", err)
	}

	entries, err := os.ReadDir(specsDir)
	if err != nil {
		t.Fatalf("read specsDir: %v", err)
	}
	if len(entries) != 16 {
		t.Fatalf("expected 16 emitted specs, got %d", len(entries))
	}

	rawSpec, err := os.ReadFile(filepath.Join(specsDir, "tavily.json"))
	if err != nil {
		t.Fatalf("read tavily.json: %v", err)
	}
	var spec map[string]any
	if err := json.Unmarshal(rawSpec, &spec); err != nil {
		t.Fatalf("unmarshal tavily.json: %v", err)
	}

	if spec["releaseRepo"] != defaultReleaseRepo {
		t.Fatalf("releaseRepo = %v, want %q", spec["releaseRepo"], defaultReleaseRepo)
	}
	if spec["id"] != "tavily" || spec["version"] != "1.0.0" {
		t.Fatalf("unexpected id/version: id=%v version=%v", spec["id"], spec["version"])
	}
	if spec["tagTemplate"] != "{id}-v{version}" {
		t.Fatalf("tagTemplate = %v, want {id}-v{version}", spec["tagTemplate"])
	}
	if spec["name"] != "tavily-v1.0.0" {
		t.Fatalf("name = %v, want tavily-v1.0.0", spec["name"])
	}

	assets, ok := spec["assets"].([]any)
	if !ok || len(assets) != 1 {
		t.Fatalf("expected 1 asset, got %#v", spec["assets"])
	}
	assetRel, _ := assets[0].(string)
	resolvedAsset := filepath.Join(specsDir, filepath.FromSlash(assetRel))
	if _, err := os.Stat(resolvedAsset); err != nil {
		t.Fatalf("emitted asset path %q (resolved %q) does not exist: %v", assetRel, resolvedAsset, err)
	}

	idx, ok := spec["index"].(map[string]any)
	if !ok {
		t.Fatalf("missing index block")
	}
	if idx["mode"] != "aggregate-history" ||
		idx["repo"] != defaultReleaseRepo ||
		idx["branch"] != "main" ||
		idx["file"] != "registry/index.json" ||
		idx["arrayField"] != "plugins" ||
		idx["idField"] != "id" ||
		idx["versionsField"] != "versions" ||
		idx["versionField"] != "version" ||
		idx["sortBy"] != "id" ||
		idx["timestampField"] != "updatedAt" ||
		idx["requireExistingIndex"] != true {
		t.Fatalf("unexpected index target: %#v", idx)
	}

	meta, ok := spec["itemMetaTemplate"].(map[string]any)
	if !ok {
		t.Fatalf("missing itemMetaTemplate")
	}
	if meta["id"] != "{{id}}" || meta["latestVersion"] != "{{version}}" || meta["kind"] != "declarative" {
		t.Fatalf("unexpected itemMetaTemplate: %#v", meta)
	}

	entry, ok := spec["entryTemplate"].(map[string]any)
	if !ok {
		t.Fatalf("missing entryTemplate")
	}
	if entry["version"] != "{{version}}" || entry["publishedAt"] != "{{generatedAt}}" {
		t.Fatalf("unexpected entryTemplate header: %#v", entry)
	}
	if entry["protocolVersion"] != float64(1) {
		t.Fatalf("protocolVersion = %#v, want 1", entry["protocolVersion"])
	}
	artTemplates, ok := entry["artifacts"].([]any)
	if !ok || len(artTemplates) != 1 {
		t.Fatalf("expected 1 artifact template, got %#v", entry["artifacts"])
	}
	art0 := artTemplates[0].(map[string]any)
	wantArt0 := map[string]any{
		"os":     "any",
		"arch":   "any",
		"url":    "{{assets[0].downloadUrl}}",
		"sha256": "{{assets[0].sha256}}",
		"size":   "{{assets[0].sizeBytes}}",
		"format": "zip",
	}
	if !reflect.DeepEqual(art0, wantArt0) {
		t.Fatalf("artifact template mismatch:\ngot:  %#v\nwant: %#v", art0, wantArt0)
	}
}

func TestEmitSpecs_SinglePluginFilterAndErrors(t *testing.T) {
	repoRoot := filepath.Join("..", "..")
	tmp := t.TempDir()
	outDir := filepath.Join(tmp, "dist")
	specsDir := filepath.Join(tmp, "specs")

	if err := cmdEmitSpecs([]string{
		"--root", repoRoot,
		"--out", outDir,
		"--specs-dir", specsDir,
		"--plugin", "deepseek",
		"--release-repo", "custom-org/custom-repo",
		"--index-branch", "release-test",
	}); err != nil {
		t.Fatalf("single plugin emit-specs failed: %v", err)
	}

	entries, err := os.ReadDir(specsDir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != "deepseek.json" {
		t.Fatalf("expected only deepseek.json, got %v", entries)
	}

	raw, err := os.ReadFile(filepath.Join(specsDir, "deepseek.json"))
	if err != nil {
		t.Fatal(err)
	}
	var spec map[string]any
	if err := json.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	if spec["releaseRepo"] != "custom-org/custom-repo" {
		t.Fatalf("releaseRepo = %v, want custom-org/custom-repo", spec["releaseRepo"])
	}
	idx := spec["index"].(map[string]any)
	if idx["repo"] != "custom-org/custom-repo" || idx["branch"] != "release-test" {
		t.Fatalf("unexpected custom index: %#v", idx)
	}

	// Unknown plugin fails fast.
	if err := cmdEmitSpecs([]string{
		"--root", repoRoot,
		"--out", filepath.Join(tmp, "dist2"),
		"--specs-dir", filepath.Join(tmp, "specs2"),
		"--plugin", "does-not-exist",
	}); err == nil {
		t.Fatal("expected error for unknown --plugin")
	}

	// Missing required --out or --specs-dir fails fast.
	if err := cmdEmitSpecs([]string{"--root", repoRoot, "--specs-dir", specsDir}); err == nil {
		t.Fatal("expected error when --out is missing")
	}
	if err := cmdEmitSpecs([]string{"--root", repoRoot, "--out", outDir}); err == nil {
		t.Fatal("expected error when --specs-dir is missing")
	}
	if err := cmdEmitSpecs([]string{"--root", repoRoot, "--out", outDir, "--specs-dir", specsDir, "--release-repo", "invalid-slug"}); err == nil {
		t.Fatal("expected error when --release-repo is invalid")
	}
}

func TestBuildLayer1Spec_MultiArtifactExecutableIndexing(t *testing.T) {
	specsDir := filepath.Join(t.TempDir(), "specs")
	outDir := filepath.Join(filepath.Dir(specsDir), "dist")
	m := manifestDoc{
		ProtocolVersion: 1,
		ID:              "execdemo",
		Name:            "Exec Demo",
		Description:     "Multi-platform executable plugin",
		Version:         "2.1.0",
		Kind:            "executable",
		Capabilities:    []string{"fetch"},
		Modes:           []string{"markdown"},
	}
	group := []packedArtifact{
		{
			PluginID: "execdemo",
			Manifest: m,
			OS:       "linux",
			Arch:     "amd64",
			ZipName:  "execdemo-2.1.0-linux-amd64.zip",
			ZipPath:  filepath.Join(outDir, "execdemo-2.1.0-linux-amd64.zip"),
		},
		{
			PluginID: "execdemo",
			Manifest: m,
			OS:       "windows",
			Arch:     "amd64",
			ZipName:  "execdemo-2.1.0-windows-amd64.zip",
			ZipPath:  filepath.Join(outDir, "execdemo-2.1.0-windows-amd64.zip"),
		},
	}

	spec, err := buildLayer1Spec(group, specsDir, emitSpecsConfig{
		releaseRepo: defaultReleaseRepo,
		indexRepo:   defaultReleaseRepo,
		indexBranch: defaultIndexBranch,
		indexFile:   defaultIndexFile,
	})
	if err != nil {
		t.Fatalf("buildLayer1Spec failed: %v", err)
	}
	if len(spec.Assets) != 2 || len(spec.EntryTemplate.Artifacts) != 2 {
		t.Fatalf("expected 2 assets and 2 artifact templates, got %d / %d", len(spec.Assets), len(spec.EntryTemplate.Artifacts))
	}
	if spec.EntryTemplate.Artifacts[0].OS != "linux" || spec.EntryTemplate.Artifacts[0].Size != "{{assets[0].sizeBytes}}" {
		t.Fatalf("unexpected artifact[0]: %+v", spec.EntryTemplate.Artifacts[0])
	}
	if spec.EntryTemplate.Artifacts[1].OS != "windows" || spec.EntryTemplate.Artifacts[1].Size != "{{assets[1].sizeBytes}}" {
		t.Fatalf("unexpected artifact[1]: %+v", spec.EntryTemplate.Artifacts[1])
	}
	if spec.EntryTemplate.Artifacts[1].URL != "{{assets[1].downloadUrl}}" || spec.EntryTemplate.Artifacts[1].SHA256 != "{{assets[1].sha256}}" {
		t.Fatalf("unexpected artifact[1] placeholders: %+v", spec.EntryTemplate.Artifacts[1])
	}
}
