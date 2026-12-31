{{- $id := printf "%s-media-job" .Release.Name }}
{{- $jobs := int .Values.media.maxJobs }}
{{- if or (lt $jobs 1) (gt $jobs 100) }}{{ fail "maxJobs must be between 1 and 100" }}{{ end }}
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ $id }}-scanner
data:
  clamd.conf: |
    Foreground yes
    DatabaseDirectory /signatures
    TCPSocket 3310
    TCPAddr 127.0.0.1
    StreamMaxLength 32M
    MaxFileSize 32M
    MaxThreads 2
    TemporaryDirectory /tmp
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: {{ $id }}
spec:
  scopes: ["Terminating"]
  hard:
    pods: "{{ $jobs }}"
    limits.cpu: "{{ mul $jobs 3 }}"
    limits.memory: "{{ mul $jobs 4 }}Gi"
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: {{ $id }}-storage
spec:
  hard:
    limits.ephemeral-storage: "{{ add 1 (mul $jobs 2) }}Gi"
---
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: {{ $id }}
spec:
  secretTargetRef:
    {{- range $key := list "host" "tls" "ca" }}
    - parameter: {{ $key }}
      name: {{ $.Values.secrets.metrics }}
      key: {{ $key }}
    {{- end }}
---
apiVersion: keda.sh/v1alpha1
kind: ScaledJob
metadata:
  name: {{ $id }}
spec:
  pollingInterval: 15
  minReplicaCount: 0
  maxReplicaCount: {{ $jobs }}
  successfulJobsHistoryLimit: 5
  failedJobsHistoryLimit: 5
  scalingStrategy:
    strategy: eager
  rollout:
    strategy: gradual
  triggers:
    - type: rabbitmq
      metadata:
        queueName: video.transcode.v1
        vhostName: /elearn
        protocol: http
        mode: QueueLength
        value: "1"
        excludeUnacknowledged: "true"
      authenticationRef:
        name: {{ $id }}
  jobTargetRef:
    parallelism: 1
    completions: 1
    backoffLimit: 0
    activeDeadlineSeconds: 840
    template:
      metadata:
        labels:
          app.kubernetes.io/name: media-job
          app.kubernetes.io/instance: {{ .Release.Name }}
      spec:
        activeDeadlineSeconds: 810
        serviceAccountName: {{ $id }}
        automountServiceAccountToken: false
        enableServiceLinks: false
        restartPolicy: Never
        terminationGracePeriodSeconds: 30
        securityContext:
          runAsNonRoot: true
          runAsUser: 1000
          runAsGroup: 1000
          fsGroup: 1000
          seccompProfile: {type: RuntimeDefault}
        affinity:
          nodeAffinity:
            requiredDuringSchedulingIgnoredDuringExecution:
              nodeSelectorTerms:
                - matchExpressions:
                    - {key: elearn.io/media, operator: In, values: ["true"]}
        tolerations:
          - {key: elearn.io/media, operator: Equal, value: "true", effect: NoSchedule}
        initContainers:
          - name: scanner
            restartPolicy: Always
            image: {{ include "elearn.image" (dict "root" . "name" "scanner") | quote }}
            securityContext:
              {{- include "elearn.security" . | nindent 14 }}
            startupProbe:
              exec:
                command:
                  - node
                  - -e
                  - |
                    const socket = require('node:net').connect(3310, '127.0.0.1')
                    socket.on('error', () => process.exit(1))
                    socket.on('data', bytes => process.exit(bytes.toString().startsWith('PONG') ? 0 : 1))
                    socket.write('zPING\0')
              periodSeconds: 3
              timeoutSeconds: 2
              failureThreshold: 50
            resources:
              requests: {cpu: 500m, memory: 2Gi, ephemeral-storage: 128Mi}
              limits: {cpu: "1", memory: 2560Mi, ephemeral-storage: 512Mi}
            volumeMounts:
              - {name: scanner-config, mountPath: /config, readOnly: true}
              - {name: signatures, mountPath: /signatures, readOnly: true}
              - {name: scan-temp, mountPath: /tmp}
        containers:
          - name: media-job
            image: {{ include "elearn.image" (dict "root" . "name" "media-job") | quote }}
            securityContext:
              {{- include "elearn.security" . | nindent 14 }}
            resources:
              requests: {cpu: "1", memory: 768Mi, ephemeral-storage: 512Mi}
              limits: {cpu: "2", memory: 1536Mi, ephemeral-storage: 1536Mi}
            envFrom:
              - configMapRef: {name: {{ $id }}}
            env:
              - name: PROCESSING_ORIGIN
                value: https://{{ .Release.Name }}-processing-api:8443
              - name: NODE_EXTRA_CA_CERTS
                value: /trust/ca.crt
              {{- range $key := list "RABBITMQ_HOST" "RABBITMQ_PORT" "RABBITMQ_USER" "RABBITMQ_PASSWORD" "RABBITMQ_VHOST" }}
              - name: {{ $key }}
                valueFrom:
                  secretKeyRef:
                    name: {{ index $.Values.secrets "media-job" }}
                    key: {{ $key }}
              {{- end }}
            volumeMounts:
              - {name: scratch, mountPath: /tmp}
              - {name: identity, mountPath: /var/run/elearn, readOnly: true}
              - {name: trust, mountPath: /trust, readOnly: true}
        volumes:
          - name: scratch
            emptyDir: {sizeLimit: 1Gi}
          - name: scan-temp
            emptyDir: {sizeLimit: 256Mi}
          - name: scanner-config
            configMap: {name: {{ $id }}-scanner}
          - name: signatures
            persistentVolumeClaim: {claimName: {{ .Values.media.signaturesClaim }}, readOnly: true}
          - name: trust
            secret:
              secretName: {{ .Values.secrets.trust }}
              items: [{key: ca.crt, path: ca.crt}]
          - name: identity
            projected:
              sources:
                - serviceAccountToken:
                    path: token
                    audience: elearn-processing
                    expirationSeconds: 600
