package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestValidateDeclarativeSpec_RejectsUnknownPlaceholderAndMissingGuide(t *testing.T) {
	m := manifestDoc{
		ProtocolVersion: 1,
		ID:              "demo",
		Name:            "Demo",
		Version:         "1.0.0",
		Kind:            "declarative",
		Capabilities:    []string{"fetch"},
		Modes:           []string{"markdown"},
		Limits:          map[string]int{"maxBatchUrls": 1},
		Guide:           "guide.md",
	}

	badVar := []byte(`{"baseUrl":"https://api.example.com","operations":{"fetch":{"method":"POST","path":"/v1","bodyTemplate":{"url":"{bogusVar}"},"response":{"extractContentPath":["content"]}}}}`)
	if err := validateDeclarativeSpec(m, badVar); err == nil {
		t.Fatal("PLUG-01 must reject unknown placeholder")
	}

	badMode := []byte(`{"baseUrl":"https://api.example.com","operations":{"fetch":{"method":"POST","path":"/v1","bodyTemplate":{"url":"{url}"},"modeOverrides":{"stealth":{"bodyFields":{"x":1}}},"response":{"extractContentPath":["content"]}}}}`)
	if err := validateDeclarativeSpec(m, badMode); err == nil {
		t.Fatal("PLUG-03 must reject undeclared mode override")
	}

	tmp := t.TempDir()
	_ = os.WriteFile(filepath.Join(tmp, "guide.md"), []byte("# Incomplete guide\n"), 0o644)
	if err := validatePluginGuide(tmp, m); err == nil {
		t.Fatal("PLUG-06 must reject guide missing standard headings")
	}
}
