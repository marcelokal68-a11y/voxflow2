#!/bin/bash
# =====================================================
# Script de Push para GitHub — VoxFlow2
# Execute este arquivo quando voltar ao computador
# chmod +x push_to_github.sh && ./push_to_github.sh
# =====================================================

echo "🚀 VoxFlow2 — Push para GitHub"
echo "================================"
echo ""
echo "Antes de executar, certifique-se de:"
echo "1. Ter criado o repositório 'voxflow2' no GitHub.com"
echo "   URL: https://github.com/new"
echo ""
echo "2. Estar autenticado no git (Personal Access Token ou SSH)"
echo ""

# Configurar o remote (substitua pelo seu usuário GitHub se necessário)
GITHUB_USER="marcelokalichsztein"
REPO_NAME="voxflow2"

git remote add origin "https://github.com/${GITHUB_USER}/${REPO_NAME}.git" 2>/dev/null || echo "Remote já existe"
git push -u origin main

echo ""
echo "✅ Push concluído!"
echo "Acesse: https://github.com/${GITHUB_USER}/${REPO_NAME}"
