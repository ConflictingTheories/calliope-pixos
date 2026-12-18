#!/bin/bash
# PixoSpritz Engine — Development Setup
# Gets a new developer from zero to running in one command.

set -e

echo "🎮 PixoSpritz Engine Setup"
echo "=========================="

# Check Node
if ! command -v node &> /dev/null; then
    echo "❌ Node.js not found. Install Node 22+ from https://nodejs.org"
    exit 1
fi
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 22 ]; then
    echo "❌ Node.js 22+ required (found $(node --version))."
    exit 1
fi
echo "✅ Node $(node --version)"

# Check npm
if ! command -v npm &> /dev/null; then
    echo "❌ npm not found."
    exit 1
fi

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

# Verify
echo ""
echo "🔍 Verifying setup..."
if node -e "const p=require('./package.json'); process.exit(p.scripts && p.scripts.verify ? 0 : 1)"; then
    npm run verify
else
    echo "⚠️  Verify script not found in package.json, skipping"
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "  npm run dev        Start the editor"
echo "  npm test           Run tests"
echo "  npm run build      Build for production"
