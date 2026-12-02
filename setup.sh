#!/bin/sh
# setup.sh — non-Windows setup guide for the deepseek-search CLI.
#
# Windows DPAPI encrypted key storage is not available on non-Windows
# platforms, so this script does not touch any files: it only prints how
# to set the DEEPSEEK_API_KEY environment variable. On Windows (including
# Git Bash / MSYS), run setup.ps1 or setup.bat instead.

case "$(uname -s)" in
    CYGWIN*|MSYS*|MINGW*)
        here="$(dirname -- "$0")"
        echo "Windows detected (Git Bash / MSYS)."
        echo "Use the DPAPI-encrypted store instead:"
        echo "  powershell -NoProfile -ExecutionPolicy Bypass -File \"$here/setup.ps1\""
        echo "  (or run setup.bat from cmd)"
        exit 0
        ;;
esac

echo "deepseek-search setup (non-Windows)"
echo
echo "Encrypted key storage (Windows DPAPI) is not available on this platform."
echo "Set the DEEPSEEK_API_KEY environment variable instead:"
echo
echo "  # bash / zsh, current shell only:"
echo "  export DEEPSEEK_API_KEY=\"sk-...\""
echo
echo "  # persistent: append the same line to ~/.bashrc (or your shell's rc file)"
echo
echo "Get a key at https://platform.deepseek.com/"
echo "The key is only ever sent to api.deepseek.com."
echo
if command -v node >/dev/null 2>&1; then
    echo "Node.js found: $(node --version)"
else
    echo "warning: Node.js (18+) was not found on PATH - install it from https://nodejs.org/ first."
fi
echo
echo "After setting the key, verify with:"
echo "  node \"$(dirname -- "$0")/deepseek-search.mjs\" doctor"
