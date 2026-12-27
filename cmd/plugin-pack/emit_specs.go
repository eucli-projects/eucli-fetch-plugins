package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const (
	defaultReleaseRepo = "eucli-projects/eucli-fetch-plugins"
	defaultIndexBranch = "main"
	defaultIndexFile   = "registry/index.json"
	defaultTagTemplate = "{id}-v{version}"
)

type emitSpecsConfig struct {
	releaseRepo string
	indexRepo   string
	indexBranch string
	indexFile   string
}

type layer1PublishSpec struct {
	ReleaseRepo      string                 `json:"releaseRepo"`
	ID               string                 `json:"id"`
	Version          string                 `json:"version"`
	TagTemplate      string                 `json:"tagTemplate"`
	Name             string                 `json:"name"`
	Body             string                 `json:"body"`
	Assets           []string               `json:"assets"`
	Index            layer1IndexTarget      `json:"index"`
	ItemMetaTemplate layer1ItemMetaTemplate `json:"itemMetaTemplate"`
	EntryTemplate    layer1EntryTemplate    `json:"entryTemplate"`
}

type layer1IndexTarget struct {
	Mode                 string `json:"mode"`
	Repo                 string `json:"repo"`
	Branch               string `json:"branch"`
	File                 string `json:"file"`
	ArrayField           string `json:"arrayField"`
	IDField              string `json:"idField"`
	VersionsField        string `json:"versionsField"`
	VersionField         string `json:"versionField"`
	SortBy               string `json:"sortBy"`
	TimestampField       string `json:"timestampField"`
	RequireExistingIndex bool   `json:"requireExistingIndex"`
}

type layer1ItemMetaTemplate struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Description   string   `json:"description"`
	Kind          string   `json:"kind"`
	Capabilities  []string `json:"capabilities"`
	Modes         []string `json:"modes"`
	LatestVersion string   `json:"latestVersion"`
}

type layer1EntryTemplate struct {
	Version          string                   `json:"version"`
	ProtocolVersion  int                      `json:"protocolVersion"`
	CLICompatibility map[string]any           `json:"cliCompatibility,omitempty"`
	PublishedAt      string                   `json:"publishedAt"`
	Artifacts        []layer1ArtifactTemplate `json:"artifacts"`
}

type layer1ArtifactTemplate struct {
	OS     string `json:"os"`
	Arch   string `json:"arch"`
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
	Size   string `json:"size"`
	Format string `json:"format"`
}

func cmdEmitSpecs(args []string) error {
	fs := flag.NewFlagSet("emit-specs", flag.ContinueOnError)
	root := fs.String("root", ".", "插件仓库根目录")
	outDir := fs.String("out", "", "打包产物外部输出目录（必填，禁止污染仓库）")
	specsDir := fs.String("specs-dir", "", "Layer-1 发布规格 JSON 外部输出目录（必填，禁止污染仓库）")
	releaseRepo := fs.String("release-repo", defaultReleaseRepo, "托管插件 GitHub Releases 的仓库 (owner/repo)")
	indexRepo := fs.String("index-repo", "", "托管静态索引的仓库 (owner/repo，默认同 --release-repo)")
	indexBranch := fs.String("index-branch", defaultIndexBranch, "静态索引所在分支")
	indexFile := fs.String("index-file", defaultIndexFile, "静态索引仓库内路径")
	pluginFilter := fs.String("plugin", "", "仅打包并生成指定插件规格（留空生成全部）")
	currentOnly := fs.Bool("current-platform", false, "可执行插件仅构建当前平台")
	if err := fs.Parse(args); err != nil {
		return err
	}

	outTrimmed := strings.TrimSpace(*outDir)
	specsTrimmed := strings.TrimSpace(*specsDir)
	if outTrimmed == "" {
		return fmt.Errorf("emit-specs 必须通过 --out 指定外部打包产物输出目录")
	}
	if specsTrimmed == "" {
		return fmt.Errorf("emit-specs 必须通过 --specs-dir 指定外部发布规格输出目录")
	}

	cfg, err := normalizeEmitSpecsConfig(*releaseRepo, *indexRepo, *indexBranch, *indexFile)
	if err != nil {
		return err
	}

	artifacts, err := packPlugins(*root, outTrimmed, strings.TrimSpace(*pluginFilter), *currentOnly)
	if err != nil {
		return err
	}
	if len(artifacts) == 0 {
		return fmt.Errorf("未产出任何插件打包产物")
	}

	count, err := emitLayer1SpecFiles(artifacts, specsTrimmed, cfg)
	if err != nil {
		return err
	}
	_, _ = fmt.Fprintf(os.Stdout, "[plugin-pack] emitted %d Layer-1 publish specs into %s (artifacts in %s)\n", count, specsTrimmed, outTrimmed)
	return nil
}

func normalizeEmitSpecsConfig(releaseRepo, indexRepo, indexBranch, indexFile string) (emitSpecsConfig, error) {
	relSlug := strings.TrimSpace(releaseRepo)
	if !isValidOwnerRepoSlug(relSlug) {
		return emitSpecsConfig{}, fmt.Errorf("--release-repo 必须是有效的 owner/repo 格式，实际为 %q", releaseRepo)
	}
	idxSlug := strings.TrimSpace(indexRepo)
	if idxSlug == "" {
		idxSlug = relSlug
	}
	if !isValidOwnerRepoSlug(idxSlug) {
		return emitSpecsConfig{}, fmt.Errorf("--index-repo 必须是有效的 owner/repo 格式，实际为 %q", indexRepo)
	}
	branch := strings.TrimSpace(indexBranch)
	if branch == "" {
		return emitSpecsConfig{}, fmt.Errorf("--index-branch 不能为空")
	}
	file := strings.TrimSpace(indexFile)
	if file == "" {
		return emitSpecsConfig{}, fmt.Errorf("--index-file 不能为空")
	}
	return emitSpecsConfig{
		releaseRepo: relSlug,
		indexRepo:   idxSlug,
		indexBranch: branch,
		indexFile:   filepath.ToSlash(file),
	}, nil
}

func isValidOwnerRepoSlug(slug string) bool {
	if strings.ContainsAny(slug, " \t\r\n:@") || strings.Contains(slug, "://") {
		return false
	}
	parts := strings.Split(slug, "/")
	if len(parts) != 2 {
		return false
	}
	owner, repo := parts[0], parts[1]
	return owner != "" && repo != "" && owner != "." && owner != ".." && repo != "." && repo != ".."
}

func isStrictSemver(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	parts := strings.Split(trimmed, ".")
	if len(parts) != 3 {
		return false
	}
	for _, seg := range parts {
		if seg == "" || (len(seg) > 1 && seg[0] == '0') {
			return false
		}
		for i := 0; i < len(seg); i++ {
			if seg[i] < '0' || seg[i] > '9' {
				return false
			}
		}
	}
	return true
}

func emitLayer1SpecFiles(artifacts []packedArtifact, specsDir string, cfg emitSpecsConfig) (int, error) {
	if err := os.MkdirAll(specsDir, 0o755); err != nil {
		return 0, fmt.Errorf("创建规格目录 %s 失败: %w", specsDir, err)
	}

	grouped := make(map[string][]packedArtifact)
	for _, art := range artifacts {
		grouped[art.PluginID] = append(grouped[art.PluginID], art)
	}
	ids := make([]string, 0, len(grouped))
	for id := range grouped {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	for _, id := range ids {
		spec, err := buildLayer1Spec(grouped[id], specsDir, cfg)
		if err != nil {
			return 0, err
		}
		raw, err := marshalPrettyJSONNoEscape(spec)
		if err != nil {
			return 0, fmt.Errorf("序列化插件 %q 发布规格失败: %w", id, err)
		}
		dest := filepath.Join(specsDir, id+".json")
		if err := os.WriteFile(dest, raw, 0o644); err != nil {
			return 0, fmt.Errorf("写入发布规格 %s 失败: %w", dest, err)
		}
	}
	return len(ids), nil
}

func buildLayer1Spec(group []packedArtifact, specsDir string, cfg emitSpecsConfig) (layer1PublishSpec, error) {
	if len(group) == 0 {
		return layer1PublishSpec{}, fmt.Errorf("buildLayer1Spec 收到空产物组")
	}
	m := group[0].Manifest
	if !isStrictSemver(m.Version) {
		return layer1PublishSpec{}, fmt.Errorf("插件 %q 版本号 %q 不符合严格 x.y.z SemVer 格式", m.ID, m.Version)
	}

	absSpecsDir, err := filepath.Abs(specsDir)
	if err != nil {
		return layer1PublishSpec{}, err
	}

	assets := make([]string, 0, len(group))
	artTemplates := make([]layer1ArtifactTemplate, 0, len(group))
	for i, art := range group {
		assetRef, err := resolveSpecAssetPath(absSpecsDir, art.ZipPath)
		if err != nil {
			return layer1PublishSpec{}, err
		}
		assets = append(assets, assetRef)
		artTemplates = append(artTemplates, layer1ArtifactTemplate{
			OS:     art.OS,
			Arch:   art.Arch,
			URL:    fmt.Sprintf("{{assets[%d].downloadUrl}}", i),
			SHA256: fmt.Sprintf("{{assets[%d].sha256}}", i),
			Size:   fmt.Sprintf("{{assets[%d].sizeBytes}}", i),
			Format: "zip",
		})
	}

	tag := fmt.Sprintf("%s-v%s", m.ID, m.Version)
	return layer1PublishSpec{
		ReleaseRepo: cfg.releaseRepo,
		ID:          m.ID,
		Version:     m.Version,
		TagTemplate: defaultTagTemplate,
		Name:        tag,
		Body:        fmt.Sprintf("Official efetch provider plugin release %s", tag),
		Assets:      assets,
		Index: layer1IndexTarget{
			Mode:                 "aggregate-history",
			Repo:                 cfg.indexRepo,
			Branch:               cfg.indexBranch,
			File:                 cfg.indexFile,
			ArrayField:           "plugins",
			IDField:              "id",
			VersionsField:        "versions",
			VersionField:         "version",
			SortBy:               "id",
			TimestampField:       "updatedAt",
			RequireExistingIndex: true,
		},
		ItemMetaTemplate: layer1ItemMetaTemplate{
			ID:            "{{id}}",
			Name:          m.Name,
			Description:   m.Description,
			Kind:          m.Kind,
			Capabilities:  m.Capabilities,
			Modes:         m.Modes,
			LatestVersion: "{{version}}",
		},
		EntryTemplate: layer1EntryTemplate{
			Version:          "{{version}}",
			ProtocolVersion:  m.ProtocolVersion,
			CLICompatibility: m.CLICompatibility,
			PublishedAt:      "{{generatedAt}}",
			Artifacts:        artTemplates,
		},
	}, nil
}

func resolveSpecAssetPath(absSpecsDir, zipPath string) (string, error) {
	absZip, err := filepath.Abs(zipPath)
	if err != nil {
		return "", err
	}
	if rel, relErr := filepath.Rel(absSpecsDir, absZip); relErr == nil {
		return filepath.ToSlash(rel), nil
	}
	return filepath.ToSlash(absZip), nil
}

func marshalPrettyJSONNoEscape(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
