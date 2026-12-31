{{- define "elearn.security" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop: ["ALL"]
{{- end -}}
{{- define "elearn.image" -}}
{{- $image := required "image required" (index .root.Values.images .name) -}}
{{- if or (contains ":latest" $image) (not (regexMatch "(:[a-zA-Z0-9_.-]+|@sha256:[0-9a-f]{64})$" $image)) -}}
{{- fail "a versioned image is required" -}}
{{- end -}}
{{- if and (ne .root.Values.environment "local") (not (regexMatch "@sha256:[0-9a-f]{64}$" $image)) -}}
{{- fail "non-local images require immutable digests" -}}
{{- end -}}
{{- $image -}}
{{- end -}}
{{- define "elearn.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
{{- end -}}
