"use client"

import React, { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Mic, MicOff, Activity, FileText, Share2, Stethoscope, 
  Send, Beaker, ChevronRight, AlertTriangle, CheckCircle,
  FlaskConical, BookOpen, Heart, Pill, ArrowRight, Upload
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'

// ────────────────────────────────────────────
// Config: URL do backend
// ────────────────────────────────────────────
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
const DEFAULT_TENANT = 'rede-dor-001'

// ────────────────────────────────────────────
// Types
// ────────────────────────────────────────────
interface ReportOutputs {
  anamnese_exame_fisico: Record<string, unknown> | null
  raciocinio_clinico: string | null
  pedidos_e_encaminhamentos: Record<string, unknown> | null
  orientacoes_paciente: string | null
  carta_encaminhamento: string | null
}

interface APIResponse {
  encounter_id: string
  status: string
  pii_sanitization: Record<string, number>
  sanitized_text?: string
  key_terms?: string
  rag_context_used?: boolean
  reports?: ReportOutputs
  outputs?: ReportOutputs
}

const TABS = [
  { id: 'anamnesis', label: 'Anamnese & Exame', icon: FileText, color: 'primary' },
  { id: 'reasoning', label: 'Raciocínio (RAG)', icon: BookOpen, color: 'blue' },
  { id: 'orders', label: 'Pedidos & Exames', icon: FlaskConical, color: 'amber' },
  { id: 'patient', label: 'Carta ao Paciente', icon: Heart, color: 'emerald' },
  { id: 'referral', label: 'Encaminhamento', icon: ArrowRight, color: 'violet' },
]

// ────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────
function formatJSON(obj: unknown): string {
  if (!obj) return '—'
  if (typeof obj === 'string') return obj
  return JSON.stringify(obj, null, 2)
}

// ────────────────────────────────────────────
// Main Component
// ────────────────────────────────────────────
export default function MedicalDashboard() {
  const [isRecording, setIsRecording] = useState(false)
  const [transcription, setTranscription] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [activeTab, setActiveTab] = useState('anamnesis')
  const [apiResponse, setApiResponse] = useState<APIResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tenantId] = useState(DEFAULT_TENANT)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ── Simular gravação ──
  const handleSimulateRecording = () => {
    setIsRecording(true)
    setTranscription('')
    setApiResponse(null)
    setError(null)
    setTimeout(() => {
      setIsRecording(false)
      setTranscription(
        'Paciente do sexo masculino, 52 anos, hipertenso e diabético há 10 anos. ' +
        'Relata dor de cabeça intensa bilateral há 2 dias, tipo pressão, sem náuseas ou vômitos. ' +
        'Pressão arterial de hoje: 160/100 mmHg. Frequência cardíaca 88 bpm, saturação O2 97%. ' +
        'Em uso de losartana 50mg e metformina 850mg. Exame físico sem alterações neurológicas focais. ' +
        'Objetivo: otimizar controle pressórico e checar HbA1c (último foi 8,2% há 6 meses).'
      )
    }, 3000)
  }

  // ── Processar com API real ──
  const handleProcessAI = async () => {
    if (!transcription) return
    setIsProcessing(true)
    setError(null)
    setApiResponse(null)

    try {
      const res = await fetch(`${API_BASE}/api/v1/report/from-text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcription,
          tenant_id: tenantId,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail || `Erro ${res.status}`)
      }

      const data: APIResponse = await res.json()
      setApiResponse(data)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      setError(msg)
    } finally {
      setIsProcessing(false)
    }
  }

  // ── Upload de arquivo de áudio ──
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsProcessing(true)
    setError(null)

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('tenant_id', tenantId)
      formData.append('generate_report', 'true')

      const res = await fetch(`${API_BASE}/api/v1/transcribe`, {
        method: 'POST',
        body: formData,
      })

      if (!res.ok) throw new Error(`Erro ${res.status}`)
      const data = await res.json()
      setTranscription(data.transcription || '')
      if (data.reports) {
        setApiResponse({
          encounter_id: 'upload-' + Date.now(),
          status: 'success',
          pii_sanitization: data.pii_metrics || {},
          reports: data.reports,
        })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro no upload'
      setError(msg)
    } finally {
      setIsProcessing(false)
    }
  }

  // ── Extrair saídas ──
  const getOutputs = (): ReportOutputs | null => {
    if (!apiResponse) return null
    return apiResponse.reports || (apiResponse.outputs ? {
      anamnese_exame_fisico: apiResponse.outputs.anamnese_exame_fisico,
      raciocinio_clinico: apiResponse.outputs.raciocinio_clinico,
      pedidos_e_encaminhamentos: apiResponse.outputs.pedidos_e_encaminhamentos,
      orientacoes_paciente: apiResponse.outputs.orientacoes_paciente,
      carta_encaminhamento: apiResponse.outputs.carta_encaminhamento,
    } : null)
  }

  const outputs = getOutputs()
  const piiCount = apiResponse ? Object.values(apiResponse.pii_sanitization || {}).reduce((a, b) => a + b, 0) : 0

  const tabColorMap: Record<string, string> = {
    primary: 'bg-primary text-primary-foreground shadow-primary/20',
    blue: 'bg-blue-600 text-white shadow-blue-600/20',
    amber: 'bg-amber-600 text-white shadow-amber-600/20',
    emerald: 'bg-emerald-600 text-white shadow-emerald-600/20',
    violet: 'bg-violet-600 text-white shadow-violet-600/20',
  }

  return (
    <div className="container mx-auto px-4 py-8">
      
      {/* ── Header ── */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap justify-between items-center mb-10 gap-4"
      >
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-primary to-blue-400">
            VoxFlow AI
          </h1>
          <p className="text-muted-foreground mt-1 text-lg">Report Factory • RAG Clínico • LGPD</p>
        </div>

        <div className="flex gap-3 items-center flex-wrap">
          {/* Status tenant */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 text-sm font-medium border border-emerald-500/20">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            Tenant: Rede D&apos;Or
          </div>
          {/* LGPD badge */}
          {piiCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-400 text-sm border border-amber-500/20">
              <CheckCircle size={14} />
              {piiCount} PII(s) mascarados
            </div>
          )}
          <div className="h-10 w-10 rounded-full border border-border bg-card flex items-center justify-center">
            <Stethoscope size={20} className="text-primary" />
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* ── COLUNA ESQUERDA: Captura ── */}
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="col-span-1 lg:col-span-5 flex flex-col gap-6"
        >
          <Card className="glass border-primary/20 backdrop-blur-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full blur-3xl" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl font-semibold">
                <Mic className="text-primary" />
                Captura Clínica
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* Botão gravação + upload */}
              <div className="flex flex-col items-center justify-center py-6 border-2 border-dashed border-border rounded-xl bg-black/20 hover:bg-black/40 transition-colors gap-4">
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleSimulateRecording}
                  disabled={isRecording || isProcessing}
                  className={`h-20 w-20 rounded-full flex items-center justify-center shadow-lg transition-all ${
                    isRecording
                      ? 'bg-destructive shadow-destructive/50'
                      : 'bg-primary hover:bg-primary/90 shadow-primary/30'
                  }`}
                >
                  {isRecording ? <MicOff size={32} className="text-white" /> : <Mic size={32} className="text-white" />}
                </motion.button>

                <p className="text-xs text-muted-foreground">
                  {isRecording ? 'Ouvindo...' : 'Clique para simular gravação'}
                </p>

                <div className="flex items-center gap-2">
                  <div className="h-px w-12 bg-border" />
                  <span className="text-xs text-muted-foreground">ou</span>
                  <div className="h-px w-12 bg-border" />
                </div>

                <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={handleFileUpload} />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessing}
                  className="border-border/50 text-muted-foreground hover:text-foreground"
                >
                  <Upload size={14} className="mr-2" />
                  Upload de Áudio (Whisper)
                </Button>

                <AnimatePresence>
                  {isRecording && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex items-center gap-2 text-destructive text-sm font-medium"
                    >
                      <motion.div
                        animate={{ scale: [1, 1.3, 1], opacity: [0.5, 1, 0.5] }}
                        transition={{ repeat: Infinity, duration: 1.2 }}
                        className="h-3 w-3 rounded-full bg-destructive"
                      />
                      Gravando consulta...
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Textarea de transcrição */}
              <div className="mt-5">
                <label className="text-sm font-medium text-muted-foreground mb-2 block">
                  Transcrição (edite se necessário):
                </label>
                <Textarea
                  value={transcription}
                  onChange={(e) => setTranscription(e.target.value)}
                  placeholder="A transcrição do áudio aparecerá aqui, ou cole seu texto..."
                  className="min-h-[160px] bg-black/40 border-border/50 focus-visible:ring-primary/50 text-sm"
                />
              </div>

              {/* Erro */}
              {error && (
                <div className="mt-3 flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Botão processar */}
              <Button
                onClick={handleProcessAI}
                disabled={!transcription || isProcessing}
                className="w-full mt-4 h-12 text-md font-bold bg-gradient-to-r from-primary to-blue-600 hover:from-primary/90 hover:to-blue-600/90 shadow-xl shadow-primary/20"
              >
                {isProcessing ? (
                  <span className="flex items-center gap-2">
                    <Activity className="animate-spin" size={18} /> Gerando relatórios...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Send size={18} /> Iniciar The Report Factory
                  </span>
                )}
              </Button>

              {/* Info da resposta */}
              {apiResponse && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm space-y-1"
                >
                  <div className="flex items-center gap-2 text-emerald-400 font-medium">
                    <CheckCircle size={16} />
                    Processamento concluído!
                  </div>
                  {apiResponse.key_terms && (
                    <p className="text-muted-foreground text-xs">
                      <strong>Termos extraídos:</strong> {apiResponse.key_terms}
                    </p>
                  )}
                  <p className="text-muted-foreground text-xs">
                    <strong>ID:</strong> {apiResponse.encounter_id?.slice(0, 8)}...
                  </p>
                  {apiResponse.rag_context_used && (
                    <Badge variant="outline" className="text-xs border-blue-500/30 text-blue-400">
                      RAG Pinecone utilizado
                    </Badge>
                  )}
                </motion.div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* ── COLUNA DIREITA: Outputs ── */}
        <motion.div
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
          className="col-span-1 lg:col-span-7"
        >
          <Card className="h-full glass border-border/40 backdrop-blur-xl">
            <CardHeader className="border-b border-border/50 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                {TABS.map((tab) => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-lg ${
                        isActive
                          ? tabColorMap[tab.color]
                          : 'text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <Icon size={13} />
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            </CardHeader>

            <CardContent className="p-6 min-h-[480px]">

              {/* Loading skeleton */}
              {isProcessing && (
                <div className="space-y-4">
                  {[...Array(4)].map((_, i) => (
                    <motion.div
                      key={i}
                      animate={{ opacity: [0.3, 0.7, 0.3] }}
                      transition={{ repeat: Infinity, duration: 1.5, delay: i * 0.2 }}
                      className={`${i === 0 ? 'h-8 w-3/4' : i === 3 ? 'h-24 w-full' : 'h-4 w-full'} bg-muted/70 rounded-md`}
                    />
                  ))}
                  <div className="my-6 flex justify-center">
                    <div className="px-4 py-2 rounded-full border border-blue-500/20 bg-blue-500/10 text-blue-400 text-xs flex items-center gap-2">
                      <Activity size={13} className="animate-pulse" />
                      Consultando Pinecone (Harrison, Merck, CID-10)...
                    </div>
                  </div>
                </div>
              )}

              {/* Empty state */}
              {!isProcessing && !apiResponse && (
                <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-center text-muted-foreground opacity-60">
                  <Activity size={60} className="mb-4 text-border" />
                  <p className="text-xl font-medium">Aguardando Input Clínico</p>
                  <p className="max-w-sm mt-2 text-sm">
                    Grave ou cole a transcrição da consulta para gerar todos os relatórios automaticamente.
                  </p>
                </div>
              )}

              {/* Outputs reais */}
              {!isProcessing && outputs && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="space-y-4"
                >
                  {/* ANAMNESE */}
                  {activeTab === 'anamnesis' && (
                    <div>
                      <h3 className="text-lg font-bold mb-4 flex items-center border-l-4 border-primary pl-3">
                        Anamnese e Exame Físico
                      </h3>
                      <div className="bg-black/30 p-5 rounded-xl border border-white/5 space-y-3">
                        {outputs.anamnese_exame_fisico ? (
                          typeof outputs.anamnese_exame_fisico === 'object' && !('resumo_livre' in outputs.anamnese_exame_fisico) ? (
                            Object.entries(outputs.anamnese_exame_fisico).map(([key, val]) => (
                              <div key={key}>
                                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
                                  {key.replace(/_/g, ' ')}
                                </p>
                                <p className="text-sm text-white/80 leading-relaxed">
                                  {typeof val === 'string' ? val : JSON.stringify(val)}
                                </p>
                              </div>
                            ))
                          ) : (
                            <pre className="text-sm text-white/80 whitespace-pre-wrap font-mono text-xs">
                              {formatJSON(outputs.anamnese_exame_fisico)}
                            </pre>
                          )
                        ) : (
                          <p className="text-muted-foreground text-sm italic">Processando...</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* RACIOCÍNIO */}
                  {activeTab === 'reasoning' && (
                    <div>
                      <h3 className="text-lg font-bold mb-4 flex items-center border-l-4 border-blue-500 pl-3">
                        Raciocínio Diagnóstico (Powered by RAG)
                      </h3>
                      <div className="bg-blue-950/20 p-5 rounded-xl border border-blue-500/20">
                        {outputs.raciocinio_clinico ? (
                          <p className="text-sm text-white/80 leading-relaxed whitespace-pre-wrap">
                            {outputs.raciocinio_clinico}
                          </p>
                        ) : (
                          <p className="text-muted-foreground text-sm italic">Nenhum raciocínio gerado.</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* PEDIDOS */}
                  {activeTab === 'orders' && (
                    <div>
                      <h3 className="text-lg font-bold mb-4 flex items-center border-l-4 border-amber-500 pl-3">
                        Pedidos de Exames e Encaminhamentos
                      </h3>
                      <div className="bg-amber-950/10 p-5 rounded-xl border border-amber-500/20 space-y-4">
                        {outputs.pedidos_e_encaminhamentos ? (
                          <pre className="text-sm text-white/80 whitespace-pre-wrap font-mono text-xs">
                            {formatJSON(outputs.pedidos_e_encaminhamentos)}
                          </pre>
                        ) : (
                          <p className="text-muted-foreground text-sm italic">Nenhum pedido gerado.</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ORIENTAÇÕES PACIENTE */}
                  {activeTab === 'patient' && (
                    <div>
                      <h3 className="text-lg font-bold mb-4 flex items-center border-l-4 border-emerald-500 pl-3">
                        Orientações ao Paciente
                      </h3>
                      <div className="bg-emerald-950/10 p-5 rounded-xl border border-emerald-500/20">
                        {outputs.orientacoes_paciente ? (
                          <p className="text-sm text-white/80 leading-relaxed whitespace-pre-wrap italic">
                            {outputs.orientacoes_paciente}
                          </p>
                        ) : (
                          <p className="text-muted-foreground text-sm italic">Nenhuma orientação gerada.</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* CARTA */}
                  {activeTab === 'referral' && (
                    <div>
                      <h3 className="text-lg font-bold mb-4 flex items-center border-l-4 border-violet-500 pl-3">
                        Carta de Encaminhamento
                      </h3>
                      <div className="bg-violet-950/10 p-5 rounded-xl border border-violet-500/20">
                        {outputs.carta_encaminhamento ? (
                          <p className="text-sm text-white/80 leading-relaxed whitespace-pre-wrap">
                            {outputs.carta_encaminhamento}
                          </p>
                        ) : (
                          <p className="text-muted-foreground text-sm italic">Nenhum encaminhamento detectado.</p>
                        )}
                      </div>
                    </div>
                  )}

                </motion.div>
              )}

            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}
