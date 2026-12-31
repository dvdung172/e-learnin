{{- $release := .Release.Name }}
{{- range $name, $env := .Values.config }}
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ $release }}-{{ $name }}
data:
  NODE_ENV: production
  {{- range $key, $value := $env }}
  {{- if regexMatch "(PASSWORD|TOKEN|CREDENTIAL|SECRET|PRIVATE_KEY|ACCESS_KEY|SEALING_KEY)" $key }}{{ fail "use secret references" }}{{ end }}
  {{ $key }}: {{ $value | quote }}
  {{- end }}
{{- end }}
{{- range $name, $svc := .Values.services }}
{{- $ctx := dict "root" $ "name" $name }}
{{- $processing := eq $name "processing-api" }}
{{- $id := printf "%s-%s" $release $name }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ $id }}
spec:
  type: ClusterIP
  selector:
    {{- include "elearn.labels" $ctx | nindent 4 }}
  ports:
    - port: {{ $svc.port }}
      targetPort: http
      name: {{ if $processing }}https{{ else }}http{{ end }}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ $id }}
spec:
  replicas: 1
  selector:
    matchLabels:
      {{- include "elearn.labels" $ctx | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "elearn.labels" $ctx | nindent 8 }}
      annotations:
        config-hash: {{ index $.Values.config $name | toJson | sha256sum }}
    spec:
      enableServiceLinks: false
      automountServiceAccountToken: {{ $processing }}
      {{- if $processing }}
      serviceAccountName: {{ $id }}
      {{- end }}
      securityContext:
        runAsNonRoot: true
        runAsUser: {{ $svc.uid }}
        runAsGroup: {{ $svc.uid }}
        fsGroup: {{ $svc.uid }}
        seccompProfile: {type: RuntimeDefault}
      containers:
        - name: {{ $name }}
          image: {{ include "elearn.image" $ctx | quote }}
          imagePullPolicy: IfNotPresent
          securityContext:
            {{- include "elearn.security" $ | nindent 12 }}
          ports:
            - name: http
              containerPort: {{ $svc.port }}
          {{- if ne $name "web" }}
          envFrom:
            - configMapRef: {name: {{ $id }}}
            - secretRef: {name: {{ index $.Values.secrets $name }}}
          env:
            - name: NODE_EXTRA_CA_CERTS
              value: {{ if $processing }}/var/run/secrets/kubernetes.io/serviceaccount/ca.crt{{ else }}/trust/ca.crt{{ end }}
            {{- if $processing }}
            - name: POD_NAMESPACE
              valueFrom:
                fieldRef: {fieldPath: metadata.namespace}
            - name: MEDIA_ACCOUNT
              value: {{ $release }}-media-job
            - name: MEDIA_SCALER
              value: {{ $release }}-media-job
            - name: MEDIA_IMAGE
              value: {{ index $.Values.images "media-job" | quote }}
            {{- end }}
          {{- end }}
          resources:
            requests: {cpu: 100m, memory: {{ $svc.memory }}, ephemeral-storage: 64Mi}
            limits: {cpu: "1", memory: {{ $svc.memory }}, ephemeral-storage: 128Mi}
          {{- range $probe, $path := dict "liveness" "live" "readiness" "ready" "startup" "live" }}
          {{ $probe }}Probe:
            httpGet:
              path: /health/{{ $path }}
              port: http
              scheme: {{ if $processing }}HTTPS{{ else }}HTTP{{ end }}
            timeoutSeconds: 3
            periodSeconds: 5
            failureThreshold: {{ if eq $probe "startup" }}24{{ else }}3{{ end }}
          {{- end }}
          volumeMounts:
            - {name: scratch, mountPath: /tmp}
            {{- if ne $name "web" }}
            - {name: trust, mountPath: /trust, readOnly: true}
            {{- end }}
            {{- if $processing }}
            - {name: tls, mountPath: /tls, readOnly: true}
            {{- end }}
      volumes:
        - name: scratch
          emptyDir: {sizeLimit: 64Mi}
        {{- if ne $name "web" }}
        - name: trust
          projected:
            sources:
              - secret:
                  name: {{ $.Values.secrets.trust }}
                  items: [{key: ca.crt, path: ca.crt}]
        {{- end }}
        {{- if $processing }}
        - name: tls
          secret: {secretName: {{ $.Values.secrets.tls }}}
        {{- end }}
{{- end }}
