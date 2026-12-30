set -euo pipefail

images=(api background processing-api media-job scanner web)
sandbox=(--rm --read-only --network none --cap-drop ALL --security-opt no-new-privileges --tmpfs /tmp:rw,size=1024m)

for service in "${images[@]}"; do
  image="elearn/$service:t9"
  user=$(docker image inspect --format '{{.Config.User}}' "$image")
  [[ "$user" =~ ^[1-9][0-9]*:[1-9][0-9]*$ ]] || { echo "Unexpected runtime user for $image" >&2; exit 1; }
done

docker run "${sandbox[@]}" elearn/web:t9 -t
docker run "${sandbox[@]}" --entrypoint clamd elearn/scanner:t9 --version
docker run "${sandbox[@]}" --cpus 2 --memory 1536m -i --entrypoint node elearn/media-job:t9 --input-type=module - <<'NODE'
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { encode } from './dist/encode.js';

for (const dependency of ['pg', '@elearn/persistence']) {
  assert.throws(() => import.meta.resolve(dependency), { code: 'ERR_MODULE_NOT_FOUND' });
}
execFileSync('ffmpeg', [
  '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30',
  '-t', '6', '-threads', '2', '-c:v', 'libx264', '/tmp/source.mp4',
]);
const result = await encode({
  cwd: '/tmp',
  progress: { encodedMs: 0 },
  signal: AbortSignal.timeout(90000),
});
assert.equal(result.paths.filter((path) => path.endsWith('/index.m3u8')).length, 3);
assert.ok(result.paths.includes('cover.jpg'));
assert.ok(result.paths.includes('master.m3u8'));
NODE

trivy image --download-db-only --no-progress
failed=0
for service in "${images[@]}"; do
  trivy image --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
    --no-progress --offline-scan --skip-db-update "elearn/$service:t9" || failed=1
done
exit "$failed"
