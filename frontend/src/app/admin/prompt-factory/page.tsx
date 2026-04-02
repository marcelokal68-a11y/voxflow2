"use client";

import React, { useEffect, useState } from "react";
import { Plus, Edit2, Trash2, X, Save, RefreshCw, FileText } from "lucide-react";

interface ReportTemplate {
  id: string;
  tenant_id: string;
  name: string;
  description: string;
  target_roles: string[];
  prompt_template: string;
  order_index: int;
  is_active: boolean;
}

export default function PromptFactory() {
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<Partial<ReportTemplate> | null>(null);

  const API_BASE = "http://localhost:8000/api/v1/admin/templates";
  // using a default tenant for testing/MVP
  const defaultTenantUrl = "?tenant_id=00000000-0000-0000-0000-000000000000";
  const defaultTenantId = "00000000-0000-0000-0000-000000000000";

  const loadTemplates = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE}${defaultTenantUrl}`);
      if (!res.ok) throw new Error("Failed to load templates");
      const data = await res.json();
      setTemplates(data || []);
    } catch (e) {
      console.error(e);
      alert("Erro ao carregar templates do backend.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;

    try {
      const method = selectedTemplate.id ? "PUT" : "POST";
      const url = selectedTemplate.id ? `${API_BASE}/${selectedTemplate.id}` : API_BASE;
      
      const payload = {
        ...selectedTemplate,
        tenant_id: selectedTemplate.tenant_id || defaultTenantId,
        target_roles: ["doctor"], // default logic for now
        is_active: selectedTemplate.is_active ?? true,
        order_index: selectedTemplate.order_index ?? 0,
      };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error("Failed to save");
      }

      setIsEditing(false);
      setSelectedTemplate(null);
      loadTemplates();
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar template.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja apagar este template?")) return;
    try {
      const res = await fetch(`${API_BASE}/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
      loadTemplates();
    } catch (e) {
      console.error(e);
      alert("Erro ao excluir template.");
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-cyan-500/30 p-8">
      <header className="mb-10 flex items-center justify-between max-w-6xl mx-auto">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-[0_0_20px_rgba(34,211,238,0.4)]">
            <FileText className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-500">
              Prompt Factory
            </h1>
            <p className="text-slate-400 text-sm mt-1">Gerencie os relatórios do VoxFlow</p>
          </div>
        </div>

        <button
          onClick={() => { setSelectedTemplate({}); setIsEditing(true); }}
          className="flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium text-white bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 shadow-lg shadow-cyan-500/20 transition-all hover:scale-105 active:scale-95"
        >
          <Plus className="w-5 h-5" />
          Novo Template
        </button>
      </header>

      <main className="max-w-6xl mx-auto">
        {isEditing && selectedTemplate ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 mb-8 shadow-xl relative overflow-hidden">
             {/* Glow effect */}
             <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-400 to-blue-500" />
             
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-semibold text-white">
                {selectedTemplate.id ? "Editar Template" : "Criar Novo Template"}
              </h2>
              <button onClick={() => setIsEditing(false)} className="text-slate-400 hover:text-white transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-2">Chave (Ex: resumo, anamnese)</label>
                  <input
                    type="text"
                    required
                    value={selectedTemplate.name || ""}
                    onChange={(e) => setSelectedTemplate({ ...selectedTemplate, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
                    placeholder="resumo"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-2">Descrição / Título no App</label>
                  <input
                    type="text"
                    required
                    value={selectedTemplate.description || ""}
                    onChange={(e) => setSelectedTemplate({ ...selectedTemplate, description: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
                    placeholder="Resumo Clínico"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-400 mb-2">Prompt Mestre (Instruções detalhadas ao LLM)</label>
                <textarea
                  required
                  rows={8}
                  value={selectedTemplate.prompt_template || ""}
                  onChange={(e) => setSelectedTemplate({ ...selectedTemplate, prompt_template: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all font-mono text-sm"
                  placeholder="Você receberá uma transcrição clínica. Extraia a queixa principal e o plano de ação..."
                />
              </div>

              <div className="flex justify-end gap-4 mt-8 pt-6 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-6 py-2.5 rounded-lg font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-6 py-2.5 rounded-lg font-medium text-white bg-cyan-600 hover:bg-cyan-500 shadow-lg shadow-cyan-500/20 transition-all hover:scale-105 active:scale-95"
                >
                  <Save className="w-5 h-5" />
                  Salvar Template
                </button>
              </div>
            </form>
          </div>
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {isLoading ? (
            <div className="col-span-full flex justify-center py-20">
              <RefreshCw className="w-8 h-8 text-cyan-500 animate-spin" />
            </div>
          ) : templates.length === 0 ? (
            <div className="col-span-full text-center py-20 bg-slate-900 border border-slate-800 rounded-2xl border-dashed">
              <p className="text-slate-400 mb-4">Nenhum template de relatório configurado.</p>
              <button
                onClick={() => { setSelectedTemplate({}); setIsEditing(true); }}
                className="text-cyan-400 hover:text-cyan-300 underline font-medium"
              >
                Crie seu primeiro relatório
              </button>
            </div>
          ) : (
            templates.map((tpl) => (
              <div key={tpl.id} className="bg-slate-900 border border-slate-800 hover:border-cyan-500/50 rounded-2xl p-6 transition-all group flex flex-col h-full">
                <div className="flex justify-between items-start mb-4">
                  <h3 className="text-lg font-bold text-white capitalize">{tpl.name}</h3>
                  <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button 
                      onClick={() => { setSelectedTemplate(tpl); setIsEditing(true); }}
                      className="text-slate-400 hover:text-blue-400 transition-colors p-1"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => handleDelete(tpl.id)}
                      className="text-slate-400 hover:text-red-400 transition-colors p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-slate-400 text-sm mb-4 line-clamp-2 leading-relaxed">
                  {tpl.description || "Sem descrição"}
                </p>
                
                <div className="mt-auto pt-4 border-t border-slate-800/50">
                  <div className="text-xs font-mono text-cyan-500/70 bg-cyan-500/10 inline-block px-2 py-1 rounded">
                    Roles: {tpl.target_roles?.join(", ") || "Todos"}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
