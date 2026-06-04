import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Eye, RefreshCw, VideoOff, AlertCircle,
  CheckCircle, Clock, LayoutGrid
} from 'lucide-react'
import { LecturerViewer, attachVideoElement } from '../services/monitoring'
import { monitoringService, examService, supabase } from '../services/supabase'

function LiveStudentFeed({ session, onSelect, formatElapsed, isSelected, onStreamReady }) {
  const videoRef = useRef(null)
  const viewerRef = useRef(null)
  const streamRef = useRef(null)
  const [connected, setConnected] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState('connecting')

  const isLive = session.isActive && !session.submitted_at

  useEffect(() => {
    if (streamRef.current && videoRef.current) {
      attachVideoElement(videoRef.current, streamRef.current)
    }
  })

  useEffect(() => {
    if (!isLive) return

    const viewer = new LecturerViewer(
      session.attemptId,
      (remoteStream) => {
        streamRef.current = remoteStream
        setConnected(true)
        attachVideoElement(videoRef.current, remoteStream)
        onStreamReady?.(session.attemptId, remoteStream)
      },
      (status) => {
        setConnectionStatus(status)
        if (status === 'connected') setConnected(true)
        if (status === 'disconnected' || status === 'error' || status === 'waiting') {
          setConnected(false)
        }
      }
    )

    viewer.start()
    viewerRef.current = viewer
    return () => {
      viewerRef.current?.stop()
      viewerRef.current = null
    }
  }, [session.attemptId, isLive, onStreamReady])

  const retryStream = (e) => {
    e.stopPropagation()
    viewerRef.current?.requestStream()
    setConnectionStatus('connecting')
  }

  const statusLabel = session.submitted_at
    ? 'SUBMITTED'
    : connected
      ? 'LIVE'
      : connectionStatus.toUpperCase()

  return (
    <div
      onClick={() => onSelect(session)}
      className={`group relative rounded-2xl border bg-slate-950 cursor-pointer overflow-hidden transition-all duration-200 ${
        isSelected 
          ? 'border-purple-600 ring-4 ring-purple-100/80 shadow-md' 
          : 'border-slate-200 hover:border-slate-300 bg-white shadow-sm'
      }`}
    >
      {/* Alert Ribbon - Stays flush at the top */}
      {session.violationCount > 0 && (
        <div className="bg-rose-600 text-white text-[10px] font-black flex items-center justify-center gap-1 py-1 px-3 tracking-wider uppercase">
          <AlertCircle className="w-3 h-3 flex-shrink-0" />
          <span>{session.violationCount} {session.violationCount === 1 ? 'Violation' : 'Violations'}</span>
        </div>
      )}

      {/* Stream Wrapper Canvas */}
      <div className="aspect-video w-full relative bg-slate-950">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
        />
        
        {/* Status indicator floating patch */}
        <div className="absolute bottom-2 left-2 flex items-center gap-1.5 bg-slate-900/80 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-bold text-white border border-white/10">
          <div
            className={`w-1.5 h-1.5 rounded-full ${
              session.submitted_at ? 'bg-blue-400' : connected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            }`}
          />
          <span>{statusLabel}</span>
        </div>

        {isLive && !connected && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-slate-400 gap-1.5 p-3">
            <VideoOff className="w-5 h-5 text-slate-500" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {connectionStatus === 'reconnecting' ? 'Reconnecting…' : 'Awaiting Video Feed'}
            </span>
            <button
              type="button"
              onClick={retryStream}
              className="mt-1 text-[9px] font-extrabold uppercase px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white transition-colors border border-white/5"
            >
              Retry Camera
            </button>
          </div>
        )}
        
        {session.submitted_at && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/60 backdrop-blur-xs text-white gap-1">
            <CheckCircle className="w-6 h-6 text-emerald-400" />
            <span className="text-[10px] font-black tracking-wider uppercase text-emerald-400">Logged Out</span>
          </div>
        )}
      </div>

      {/* Identity Row info bar */}
      <div className="p-3 bg-white border-t border-slate-100 flex justify-between items-center gap-2">
        <h4 className="text-xs font-bold text-slate-800 truncate">
          {session.student?.full_name || session.studentName || 'Student'}
        </h4>
        <span className="text-[10px] font-bold text-slate-400 shrink-0 flex items-center gap-1">
          <Clock className="w-3 h-3 text-slate-300" />
          {formatElapsed(session.started_at)}
        </span>
      </div>
    </div>
  )
}

export default function ExamMonitorDashboard() {
  const { examId } = useParams()
  const navigate = useNavigate()

  const [exam, setExam] = useState(null)
  const [sessions, setSessions] = useState([])
  const [selectedSession, setSelectedSession] = useState(null)
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [liveAlerts, setLiveAlerts] = useState([])
  const [liveStreams, setLiveStreams] = useState({})
  const focusVideoRef = useRef(null)

  const handleStreamReady = useCallback((attemptId, stream) => {
    setLiveStreams(prev => ({ ...prev, [attemptId]: stream }))
  }, [])

  const focusVideoCallbackRef = useCallback((node) => {
    focusVideoRef.current = node
    if (!node) return
    const stream = liveStreams[selectedSession?.id]
    if (stream) attachVideoElement(node, stream)
  }, [selectedSession?.id, liveStreams])

  useEffect(() => {
    const id = selectedSession?.id
    if (id && liveStreams[id] && focusVideoRef.current) {
      attachVideoElement(focusVideoRef.current, liveStreams[id])
    }
  }, [selectedSession?.id, liveStreams])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true)
    try {
      const examMeta = await examService.getExamDetails(examId)
      setExam(examMeta)

      const rows = await monitoringService.getActiveExamSessions(examId)
      const enriched = await Promise.all(
        (rows || []).map(async sess => {
          const events = await monitoringService.getViolationLogs(sess.id)
          return {
            ...sess,
            attemptId: sess.id,
            violationCount: events.length,
            events
          }
        })
      )
      setSessions(enriched)
      setSelectedSession(prev => {
        if (!prev) return prev
        const match = enriched.find(s => s.id === prev.id)
        if (match) {
          setLogs(match.events)
          return match
        }
        return prev
      })
    } catch (err) {
      console.error('Monitor fetch error:', err)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [examId])

  useEffect(() => {
    fetchData()
  }, [examId])

  useEffect(() => {
    const channel = supabase
      .channel(`proctor-dashboard:${examId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'monitoring_logs' },
        (payload) => {
          const row = payload.new
          if (!row?.attempt_id) return
          const alertId = row.id || `${row.attempt_id}-${Date.now()}`
          setLiveAlerts(prev =>
            [
              {
                id: alertId,
                attemptId: row.attempt_id,
                eventType: row.event_type,
                description: row.description,
                severity: row.severity,
                at: row.timestamp
              },
              ...prev
            ].slice(0, 5)
          )
          setTimeout(() => {
            setLiveAlerts(prev => prev.filter(a => a.id !== alertId))
          }, 8000)
          fetchData(true)
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'student_exam_attempts', filter: `exam_id=eq.${examId}` },
        () => fetchData(true)
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'student_exam_attempts', filter: `exam_id=eq.${examId}` },
        () => fetchData(true)
      )
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [examId, fetchData])

  useEffect(() => {
    if (selectedSession) setLogs(selectedSession.events || [])
  }, [selectedSession])

  const formatElapsed = (timestamp) => {
    if (!timestamp) return '0m'
    const diff = Math.max(0, Math.floor((now - new Date(timestamp).getTime()) / 1000))
    return `${Math.floor(diff / 60)}m ${diff % 60}s`
  }

  const activeSessions = sessions.filter(s => s.isActive)
  const submittedSessions = sessions.filter(s => !s.isActive)

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-purple-200 border-t-purple-600 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased pb-12">
      
      {/* ACTION BAR STICKY HEADER */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 sticky top-0 z-40 shadow-xs">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button 
              onClick={() => navigate(-1)} 
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors"
              title="Go back"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black text-slate-900 uppercase tracking-wider">Live Examination Feed</h1>
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
              </div>
              <p className="text-xs text-slate-500 font-medium truncate max-w-xl">{exam?.title}</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4 shrink-0">
            {/* Inline Micro Statistics Metrics Bar (Saves layout weight) */}
            <div className="hidden md:flex items-center gap-4 text-[11px] font-bold text-slate-400 uppercase tracking-wider border-l pl-4 border-slate-200">
              <div>Active: <span className="text-slate-900 font-black">{activeSessions.length}</span></div>
              <div>Submitted: <span className="text-slate-900 font-black">{submittedSessions.length}</span></div>
            </div>

            <button
              onClick={() => fetchData(false)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 shadow-xs transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-400 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </header>

      {/* CORE WORKSPACE PANEL CONTAINER */}
      <div className="max-w-[1600px] mx-auto px-6 mt-6 space-y-4">
        
        {/* DISCRETE TICKER LOG FOR IMMEDIATE INSTANT INCIDENTS */}
        {liveAlerts.length > 0 && (
          <div className="bg-rose-50 border border-rose-100 rounded-2xl p-3.5 space-y-1.5 max-h-32 overflow-y-auto shadow-inner animate-fade-in">
            {liveAlerts.map(alert => (
              <div key={alert.id} className="flex items-center gap-2 text-xs text-rose-900 font-medium">
                <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>
                  <strong>{alert.eventType?.replace(/_/g, ' ')}</strong> — {alert.description}
                </span>
              </div>
            ))}
          </div>
        )}

        {sessions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center max-w-md mx-auto mt-12 shadow-sm">
            <LayoutGrid className="w-10 h-10 text-slate-300 mx-auto mb-3 stroke-[1.5]" />
            <h3 className="font-bold text-slate-800 text-sm">No connected students yet</h3>
            <p className="text-slate-400 text-xs mt-1">Students will populate here once they log into the exam room link.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            
            {/* GRID POOL VIEWPORT COLUMN */}
            <div className="lg:col-span-2 space-y-6">
              {activeSessions.length > 0 && (
                <section>
                  <h2 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-3">
                    Active Candidates ({activeSessions.length})
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {activeSessions.map(session => (
                      <LiveStudentFeed
                        key={session.id}
                        session={session}
                        isSelected={selectedSession?.id === session.id}
                        onSelect={setSelectedSession}
                        formatElapsed={formatElapsed}
                        onStreamReady={handleStreamReady}
                      />
                    ))}
                  </div>
                </section>
              )}

              {submittedSessions.length > 0 && (
                <section>
                  <h2 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-3">
                    Completed/Logged Out ({submittedSessions.length})
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {submittedSessions.map(session => (
                      <LiveStudentFeed
                        key={session.id}
                        session={session}
                        isSelected={selectedSession?.id === session.id}
                        onSelect={setSelectedSession}
                        formatElapsed={formatElapsed}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* DEDICATED GRANULAR INSPECTOR FLYOUT COLUMN */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 lg:sticky lg:top-24 max-h-[84vh] overflow-y-auto shadow-sm">
              {selectedSession ? (
                <div className="space-y-5 animate-fade-in">
                  <div>
                    <h3 className="font-black text-slate-900 text-base tracking-tight">{selectedSession.student?.full_name}</h3>
                    <p className="text-xs text-slate-400 font-medium mt-0.5">
                      {selectedSession.isActive ? 'Active examination log' : 'Session complete'} · {formatElapsed(selectedSession.started_at)}
                    </p>
                  </div>

                  {selectedSession.isActive && !selectedSession.submitted_at && (
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-950 aspect-video shadow-xs">
                      <video
                        ref={focusVideoCallbackRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      {!liveStreams[selectedSession.id] && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-[11px] text-slate-400 font-semibold px-4 text-center gap-2">
                          <div className="w-5 h-5 border-2 border-slate-700 border-t-slate-400 rounded-full animate-spin" />
                          Handshaking connection...
                        </div>
                      )}
                      {liveStreams[selectedSession.id] && (
                        <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-emerald-600 px-2 py-0.5 rounded text-[9px] font-black tracking-wider uppercase text-white shadow-xs">
                          Live Monitor Focus
                        </div>
                      )}
                    </div>
                  )}

                  {/* Clean Diagnostic Summary Counter Strip */}
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Tab Switches', key: 'TAB_SWITCH' },
                      { label: 'Fullscreen Exits', key: 'FULLSCREEN_EXIT' },
                      { label: 'Blocked Copy/Paste', match: 'BLOCKED' },
                      { label: 'Webcam Status', key: 'WEBCAM' }
                    ].map(({ label, key, match }) => {
                      const count = logs.filter(l =>
                        match ? l.event_type?.includes(match) : l.event_type === key || l.event_type?.startsWith(key)
                      ).length
                      return (
                        <div key={label} className="p-3 rounded-xl border border-slate-100 bg-slate-50/50 text-center">
                          <p className={`text-base font-black ${count ? 'text-rose-600' : 'text-slate-300'}`}>
                            {count}
                          </p>
                          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-0.5">{label}</p>
                        </div>
                      )
                    })}
                  </div>

                  {/* Micro Incident Event Log Stream */}
                  <div>
                    <h4 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-2">Detailed Violation Journal</h4>
                    {logs.length === 0 ? (
                      <div className="text-center py-6 border border-dashed rounded-xl border-slate-200">
                        <p className="text-xs text-slate-400 font-medium">No system alerts flagged for this student.</p>
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {logs.map(log => (
                          <div
                            key={log.id}
                            className={`p-3 rounded-xl text-xs border ${
                              log.severity === 'critical'
                                ? 'bg-rose-50 border-rose-100 text-rose-950'
                                : 'bg-amber-50 border-amber-100 text-amber-950'
                            }`}
                          >
                            <div className="flex justify-between items-center font-bold gap-2">
                              <span className="uppercase tracking-wide text-[10px]">{log.event_type?.replace(/_/g, ' ')}</span>
                              <span className="text-slate-400 font-semibold text-[10px] shrink-0">
                                {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                              </span>
                            </div>
                            <p className="mt-1 opacity-80 text-xs font-medium leading-normal">{log.description}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-20 text-slate-400">
                  <Eye className="w-6 h-6 mx-auto mb-2 opacity-40 text-slate-400 stroke-[2]" />
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Inspector Terminal</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-[180px] mx-auto leading-relaxed">Select any active student monitor card to examine live metrics or violation trails.</p>
                </div>
              )}
            </div>

          </div>
        )}
      </div>
    </div>
  )
}