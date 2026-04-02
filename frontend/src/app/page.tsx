"use client"

import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// ─────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'
const DEFAULT_TENANT = 'rede-dor-001'
const DEFAULT_ROLE = 'doctor' // Test

// ─────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────
interface APIResponse {
  encounter_id: string
  status: string
  pii_sanitization: Record<string, number>
  key_terms?: string
  rag_context_used?: boolean
  reports?: Record<string, any>
}

// ─────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────
function formatOutput(val: unknown): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>
    if ('resumo_livre' in obj && typeof obj.resumo_livre === 'string') return obj.resumo_livre
    return Object.entries(obj)
      .map(([k, v]) => `${k.replace(/_/g, ' ').toUpperCase()}:\n${typeof v === 'string' ? v : JSON.stringify(v, null, 2)}`)
      .join('\n\n')
  }
  return String(val)
}

function getTabColor(index: number) {
  const colors = [
    { color: '#6366f1', bg: 'rgba(99,102,241,0.12)', border: 'rgba(99,102,241,0.3)', icon: '📋' },
    { color: '#06b6d4', bg: 'rgba(6,182,212,0.1)', border: 'rgba(6,182,212,0.25)', icon: '🧠' },
    { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', border: 'rgba(245,158,11,0.25)', icon: '🧪' },
    { color: '#10b981', bg: 'rgba(16,185,129,0.1)', border: 'rgba(16,185,129,0.25)', icon: '💊' },
    { color: '#a855f7', bg: 'rgba(168,85,247,0.1)', border: 'rgba(168,85,247,0.25)', icon: '📤' },
  ];
  return colors[index % colors.length];
}

// ─────────────────────────────────────────────────────
// Subcomponents
// ─────────────────────────────────────────────────────
function WaveVisualizer({ active }: { active: boolean }) {
  const bars = [1, 2, 3, 4, 5, 4, 3, 2, 1, 2, 3, 4, 5, 4, 3]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 40 }}>
      {bars.map((h, i) => (
        <div
          key={i}
          className="wave-bar"
          style={{
            height: active ? `${h * 6}px` : '4px',
            animationDelay: `${i * 60}ms`,
            animationPlayState: active ? 'running' : 'paused',
            opacity: active ? 1 : 0.3,
            transition: 'height 0.3s ease',
          }}
        />
      ))}
    </div>
  )
}

function StatBadge({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '10px 16px', borderRadius: 10,
      background: `${color}15`, border: `1px solid ${color}30`,
    }}>
      <span style={{ fontSize: 20, fontWeight: 800, color }}>{value}</span>
      <span style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>{label}</span>
    </div>
  )
}

function EmptyState() {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', minHeight: 360, gap: 16, opacity: 0.6,
    }}>
      <div className="animate-float" style={{ fontSize: 64 }}>🏥</div>
      <p style={{ fontSize: 18, fontWeight: 600, color: '#9ca3af' }}>Aguardando consulta</p>
      <p style={{ fontSize: 13, color: '#6b7280', textAlign: 'center', maxWidth: 300, lineHeight: 1.6 }}>
        Grave, faça upload ou cole a transcrição da consulta para gerar os relatórios clínicos automaticamente.
      </p>
    </div>
  )
}

function LoadingSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[80, 100, 60, 100, 40, 100].map((w, i) => (
        <div
          key={i}
          className="shimmer"
          style={{
            height: i === 4 ? 80 : 18,
            width: `${w}%`,
            borderRadius: 8,
            animationDelay: `${i * 0.15}s`,
          }}
        />
      ))}
      <div style={{
        marginTop: 24, padding: '10px 20px', borderRadius: 999,
        background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)',
        color: '#818cf8', fontSize: 13, textAlign: 'center',
      }}>
        ⚡ Consultando base RAG clínica (Harrison, Merck, CID-10)...
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────
export default function VoxFlowDashboard() {
  const [isRecording, setIsRecording] = useState(false)
  const [transcription, setTranscription] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [activeTab, setActiveTab] = useState<string | null>(null)
  const [apiResponse, setApiResponse] = useState<APIResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [recordingTime, setRecordingTime] = useState(0)
  
  const fileInputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<BlobPart[]>([])

  // Timer de gravação
  useEffect(() => {
    if (isRecording) {
      timerRef.current = setInterval(() => setRecordingTime(t => t + 1), 1000)
    } else {
      if (timerRef.current) clearInterval(timerRef.current)
      setRecordingTime(0)
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [isRecording])

  const formatTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  // Gravação Real via MediaRecorder API
  const handleRecord = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false)
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mediaRecorder = new MediaRecorder(stream);
        mediaRecorderRef.current = mediaRecorder;
        audioChunksRef.current = [];
        
        mediaRecorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        mediaRecorder.onstop = async () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          stream.getTracks().forEach(track => track.stop());
          await uploadAudioBlob(audioBlob, "recording.webm");
        };

        mediaRecorder.start();
        setIsRecording(true)
        setApiResponse(null)
        setError(null)
        setTranscription('')
      } catch (err) {
        console.error("Erro ao acessar microfone", err);
        setError("Erro ao acessar microfone. Verifique as permissões do seu navegador.");
      }
    }
  }

  // Processar com AI
  const handleProcess = async () => {
    if (!transcription.trim()) return
    setIsProcessing(true)
    setError(null)
    setApiResponse(null)

    try {
      const res = await fetch(`${API_BASE}/api/v1/report/from-text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcription, tenant_id: DEFAULT_TENANT }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail || `Erro HTTP ${res.status}`)
      }
      const data: APIResponse = await res.json()
      setApiResponse(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido')
    } finally {
      setIsProcessing(false)
    }
  }

  const uploadAudioBlob = async (blob: Blob, filename: string) => {
    setIsProcessing(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('file', blob, filename)
      formData.append('tenant_id', DEFAULT_TENANT)
      formData.append('user_role', DEFAULT_ROLE)
      formData.append('generate_report', 'true')
      
      const res = await fetch(`${API_BASE}/api/v1/transcribe`, { method: 'POST', body: formData })
      if (!res.ok) throw new Error(`Erro na API (${res.status})`)
      const data = await res.json()
      
      setTranscription(data.transcription || '')
      if (data.reports) {
        setApiResponse({
          encounter_id: 'upload-' + Date.now(),
          status: 'success',
          pii_sanitization: data.pii_metrics || {},
          reports: data.reports,
        })
        const firstKey = Object.keys(data.reports)[0]
        if (firstKey) setActiveTab(firstKey)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar gravação/upload')
    } finally {
      setIsProcessing(false)
    }
  }

  // Upload de áudio
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    await uploadAudioBlob(file, file.name);
  }

  // Copiar relatório
  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id)
      setTimeout(() => setCopied(null), 2000)
    })
  }

  const outputs = apiResponse?.reports || null
  const piiTotal = Object.values(apiResponse?.pii_sanitization || {}).reduce((a, b) => a + b, 0)
  
  // Create dynamic tabs based on outputs keys
  const dynamicTabs = outputs ? Object.keys(outputs).map((key, index) => {
    const styling = getTabColor(index)
    return {
      id: key,
      label: key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
      shortLabel: key,
      ...styling
    }
  }) : []

  const currentTab = dynamicTabs.find(t => t.id === activeTab) || dynamicTabs[0]
  const currentOutput = (outputs && activeTab && outputs[activeTab]) ? formatOutput(outputs[activeTab]) : ''

  return (
    <div style={{ minHeight: '100vh', padding: '24px', maxWidth: 1400, margin: '0 auto' }}>

      {/* ── NAVBAR ── */}
      <motion.nav
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 32, padding: '14px 24px',
          borderRadius: 16, background: 'rgba(15,20,40,0.7)',
          backdropFilter: 'blur(20px)', border: '1px solid rgba(99,102,241,0.15)',
        }}
      >
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 10,
            background: 'linear-gradient(135deg, #6366f1 0%, #06b6d4 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 20, boxShadow: '0 4px 20px rgba(99,102,241,0.4)',
          }}>⚕️</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.5px' }}>
              <span className="gradient-text">VoxFlow</span>
              <span style={{ color: '#4b5563', fontWeight: 400, fontSize: 14, marginLeft: 6 }}>AI</span>
            </div>
            <div style={{ fontSize: 11, color: '#4b5563', marginTop: -2 }}>Report Factory • RAG Clínico • LGPD</div>
          </div>
        </div>

        {/* Status indicators */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '6px 14px', borderRadius: 999,
            background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)',
            fontSize: 12, color: '#10b981', fontWeight: 600,
          }}>
            <span className="status-dot online" />
            Backend Online
          </div>
          <div style={{
            padding: '6px 14px', borderRadius: 999,
            background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)',
            fontSize: 12, color: '#818cf8', fontWeight: 600,
          }}>
            🏥 Rede D&apos;Or
          </div>
          {piiTotal > 0 && (
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              style={{
                padding: '6px 14px', borderRadius: 999,
                background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)',
                fontSize: 12, color: '#f59e0b', fontWeight: 600,
              }}
            >
              🔒 {piiTotal} PII(s) LGPD
            </motion.div>
          )}
        </div>
      </motion.nav>

      {/* ── MAIN GRID ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: 24 }}>

        {/* ══════════════════════════════════════════════
            COLUNA ESQUERDA: Captura
        ══════════════════════════════════════════════ */}
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
        >

          {/* Card: Microfone */}
          <div className="glass-strong" style={{ borderRadius: 20, padding: '28px 24px' }}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, color: '#9ca3af', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                Captura Clínica
              </h2>
            </div>

            {/* Mic button */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
              <div style={{ position: 'relative' }}>
                {isRecording && (
                  <>
                    {[1, 2, 3].map(i => (
                      <motion.div
                        key={i}
                        animate={{ scale: [1, 1.5 + i * 0.3, 1], opacity: [0.5, 0, 0.5] }}
                        transition={{ repeat: Infinity, duration: 2, delay: i * 0.4 }}
                        style={{
                          position: 'absolute', inset: -i * 14,
                          borderRadius: '50%', border: '2px solid rgba(239,68,68,0.4)',
                        }}
                      />
                    ))}
                  </>
                )}
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleRecord}
                  disabled={isProcessing}
                  className={isRecording ? 'mic-recording' : 'glow-primary'}
                  style={{
                    width: 96, height: 96, borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: 'none', cursor: isProcessing ? 'not-allowed' : 'pointer',
                    fontSize: 36,
                    background: isRecording
                      ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
                      : 'linear-gradient(135deg, #6366f1 0%, #06b6d4 100%)',
                    boxShadow: isRecording
                      ? '0 8px 32px rgba(239,68,68,0.5)'
                      : '0 8px 32px rgba(99,102,241,0.4)',
                    transition: 'all 0.3s ease',
                  }}
                >
                  {isRecording ? '⏹' : '🎙️'}
                </motion.button>
              </div>

              {/* Wave ou instrução */}
              <AnimatePresence mode="wait">
                {isRecording ? (
                  <motion.div
                    key="recording"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}
                  >
                    <WaveVisualizer active={true} />
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
                      padding: '6px 16px', borderRadius: 999,
                    }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444' }} className="animate-pulse" />
                      <span style={{ fontSize: 13, color: '#ef4444', fontWeight: 600 }}>
                        Gravando • {formatTime(recordingTime)}
                      </span>
                    </div>
                    <p style={{ fontSize: 12, color: '#6b7280' }}>Clique ⏹ para parar e carregar demo</p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="idle"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    style={{ textAlign: 'center' }}
                  >
                    <p style={{ fontSize: 13, color: '#6b7280' }}>Clique para iniciar gravação</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Upload */}
              <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ flex: 1, height: 1, background: 'rgba(99,102,241,0.15)' }} />
                <span style={{ fontSize: 11, color: '#4b5563' }}>ou</span>
                <div style={{ flex: 1, height: 1, background: 'rgba(99,102,241,0.15)' }} />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                style={{ display: 'none' }}
                onChange={handleUpload}
              />
              <button
                className="btn-secondary"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing}
                style={{ width: '100%' }}
              >
                <span>📁</span> Upload Áudio (Whisper API)
              </button>
            </div>
          </div>

          {/* Card: Transcrição */}
          <div className="glass-strong" style={{ borderRadius: 20, padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Transcrição
              </h3>
              {transcription && (
                <span style={{ fontSize: 11, color: '#4b5563' }}>
                  {transcription.length} chars
                </span>
              )}
            </div>

            <textarea
              value={transcription}
              onChange={e => setTranscription(e.target.value)}
              placeholder="Cole o texto da consulta ou grave para transcrevê-la automaticamente..."
              rows={6}
              style={{ marginBottom: 16 }}
            />

            {/* Erro */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  style={{
                    display: 'flex', gap: 8, padding: '10px 14px', borderRadius: 10,
                    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                    color: '#ef4444', fontSize: 13, marginBottom: 12,
                  }}
                >
                  ⚠️ {error}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Botão processar */}
            <button
              className="btn-primary"
              onClick={handleProcess}
              disabled={!transcription.trim() || isProcessing}
            >
              <span>
                {isProcessing ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <motion.span
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                      style={{ display: 'inline-block' }}
                    >⚙️</motion.span>
                    Gerando relatórios...
                  </span>
                ) : (
                  '⚡ Iniciar Report Factory'
                )}
              </span>
            </button>

            {/* Success info */}
            <AnimatePresence>
              {apiResponse && !isProcessing && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  style={{
                    marginTop: 14, padding: '14px 16px', borderRadius: 12,
                    background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)',
                  }}
                >
                  <p style={{ fontSize: 13, color: '#10b981', fontWeight: 700, marginBottom: 8 }}>
                    ✅ {dynamicTabs.length} relatórios gerados com sucesso!
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <StatBadge label="PII LGPD" value={piiTotal} color="#f59e0b" />
                    <StatBadge label="RAG" value={apiResponse.rag_context_used ? '✓' : '—'} color="#06b6d4" />
                    <StatBadge label="ID" value={apiResponse.encounter_id?.slice(0, 6) + '…'} color="#a855f7" />
                  </div>
                  {apiResponse.key_terms && (
                    <p style={{ fontSize: 11, color: '#4b5563', marginTop: 8, lineHeight: 1.5 }}>
                      🏷️ <strong style={{ color: '#6b7280' }}>Termos:</strong> {apiResponse.key_terms}
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* ══════════════════════════════════════════════
            COLUNA DIREITA: Relatórios
        ══════════════════════════════════════════════ */}
        <motion.div
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
          className="glass-strong"
          style={{ borderRadius: 20, display: 'flex', flexDirection: 'column', minHeight: 640 }}
        >
          {/* Header dos outputs */}
          <div style={{
            padding: '20px 24px', borderBottom: '1px solid rgba(99,102,241,0.1)',
            display: 'flex', flexDirection: 'column', gap: 16,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 15, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                📄 Relatórios Clínicos
              </h2>
              {outputs && (
                <div style={{ display: 'flex', gap: 6 }}>
                  {dynamicTabs.map(t => (
                    <div
                      key={t.id}
                      title={t.label}
                      style={{
                        width: 8, height: 8, borderRadius: '50%',
                        background: t.color, opacity: 0.7,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {dynamicTabs.map(tab => (
                <button
                  key={tab.id}
                  className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                  style={activeTab === tab.id ? {
                    color: tab.color,
                    background: tab.bg,
                    borderColor: tab.border,
                  } : {}}
                >
                  <span>{tab.icon}</span>
                  <span>{tab.label}</span>
                  {outputs && (
                    <span style={{
                      width: 6, height: 6, borderRadius: '50%',
                      background: tab.color, opacity: 0.8,
                    }} />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Content */}
          <div style={{ flex: 1, padding: '24px', overflow: 'auto' }}>
            <AnimatePresence mode="wait">
              {isProcessing ? (
                <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <LoadingSkeleton />
                </motion.div>
              ) : !outputs ? (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <EmptyState />
                </motion.div>
              ) : (
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.2 }}
                >
                  {/* Header do relatório */}
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    marginBottom: 20,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 4, height: 24, borderRadius: 2,
                        background: currentTab.color,
                        boxShadow: `0 0 12px ${currentTab.color}60`,
                      }} />
                      <h3 style={{ fontSize: 17, fontWeight: 700, color: '#e8eaf6' }}>
                        {currentTab.icon} {currentTab.label}
                      </h3>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {currentOutput && (
                        <button
                          className="btn-secondary"
                          style={{ padding: '6px 14px', fontSize: 12 }}
                          onClick={() => handleCopy(currentOutput, activeTab)}
                        >
                          {copied === activeTab ? '✅ Copiado!' : '📋 Copiar'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Conteúdo */}
                  {currentOutput ? (
                    <div style={{
                      background: `${currentTab.bg}`,
                      border: `1px solid ${currentTab.border}`,
                      borderRadius: 14, padding: '20px',
                    }}>
                      <p style={{
                        fontSize: 14, lineHeight: 1.8, color: '#d1d5db',
                        whiteSpace: 'pre-wrap', fontFamily: 'Inter, sans-serif',
                      }}>
                        {currentOutput}
                      </p>

                      {/* Mock indicator para modo sem API key */}
                      {currentOutput.includes('[MOCK') && (
                        <div style={{
                          marginTop: 16, padding: '10px 14px', borderRadius: 8,
                          background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)',
                          fontSize: 12, color: '#f59e0b',
                        }}>
                          ℹ️ Modo demo (configure <code style={{ background: 'rgba(0,0,0,0.3)', padding: '1px 6px', borderRadius: 4 }}>OPENAI_API_KEY</code> no <code style={{ background: 'rgba(0,0,0,0.3)', padding: '1px 6px', borderRadius: 4 }}>.env</code> para relatórios reais com IA)
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{
                      padding: '32px', textAlign: 'center',
                      background: 'rgba(0,0,0,0.2)', borderRadius: 14,
                      color: '#4b5563', fontSize: 14,
                    }}>
                      — Sem conteúdo para este relatório —
                    </div>
                  )}

                  {/* Navegação entre abas */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 12 }}>
                    {dynamicTabs.findIndex(t => t.id === activeTab) > 0 && (
                      <button
                        className="btn-secondary"
                        style={{ flex: 1 }}
                        onClick={() => setActiveTab(dynamicTabs[dynamicTabs.findIndex(t => t.id === activeTab) - 1].id)}
                      >
                        ← {dynamicTabs[dynamicTabs.findIndex(t => t.id === activeTab) - 1].label}
                      </button>
                    )}
                    {dynamicTabs.findIndex(t => t.id === activeTab) < dynamicTabs.length - 1 && (
                      <button
                        className="btn-secondary"
                        style={{ flex: 1, marginLeft: 'auto' }}
                        onClick={() => setActiveTab(dynamicTabs[dynamicTabs.findIndex(t => t.id === activeTab) + 1].id)}
                      >
                        {dynamicTabs[dynamicTabs.findIndex(t => t.id === activeTab) + 1].label} →
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Footer com stats */}
          {outputs && (
            <div style={{
              padding: '14px 24px', borderTop: '1px solid rgba(99,102,241,0.1)',
              display: 'flex', gap: 16, alignItems: 'center',
            }}>
              <span style={{ fontSize: 12, color: '#4b5563' }}>
                ID: <span style={{ color: '#6b7280', fontFamily: 'monospace' }}>{apiResponse?.encounter_id?.slice(0, 12)}…</span>
              </span>
              <span style={{ fontSize: 12, color: '#4b5563' }}>•</span>
              <span style={{ fontSize: 12, color: '#4b5563' }}>
                {dynamicTabs.length} relatórios • LangGraph One-to-Many
              </span>
              {apiResponse?.rag_context_used && (
                <>
                  <span style={{ fontSize: 12, color: '#4b5563' }}>•</span>
                  <span style={{ fontSize: 12, color: '#06b6d4' }}>⚡ RAG Pinecone</span>
                </>
              )}
            </div>
          )}
        </motion.div>
      </div>

      {/* ── RODAPÉ ── */}
      <motion.footer
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        style={{
          marginTop: 32, textAlign: 'center',
          fontSize: 12, color: '#374151',
          display: 'flex', justifyContent: 'center', gap: 16,
        }}
      >
        <span>VoxFlow AI v1.0</span>
        <span>•</span>
        <span>FastAPI + LangGraph + Pinecone</span>
        <span>•</span>
        <span>🔒 LGPD Compliant</span>
        <span>•</span>
        <span>RAG: Harrison, Merck, CID-10</span>
      </motion.footer>
    </div>
  )
}
