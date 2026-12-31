set -euo pipefail

out=$(mktemp -d "${RUNNER_TEMP:?}/ci-tools.XXXXXXXX")

install_tool() {
  local archive="$out/$1.tar.gz"
  curl --fail --silent --show-error --location --retry 3 --output "$archive" "$2"
  printf '%s  %s\n' "$3" "$archive" | sha256sum --check -
  tar -xzf "$archive" -C "$out" "${4:-$1}"
}

install_tool actionlint https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz 8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
install_tool gitleaks https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
install_tool trivy https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6
install_tool helm https://get.helm.sh/helm-v4.3.3-linux-amd64.tar.gz 6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656 linux-amd64/helm
mv "$out/linux-amd64/helm" "$out/helm"
echo "$out" >> "${GITHUB_PATH:?}"
