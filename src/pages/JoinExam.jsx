import React, { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, Check, ShieldCheck, X } from 'lucide-react'
import { supabase } from '../services/supabase'
import { parseServerDate } from '../utils/helpers'

let faceApiLoaded = false
async function loadFaceApi() {
  if (faceApiLoaded) return
  if (!window.faceapi) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js'
      s.onload = resolve
      s.onerror = reject
      document.head.appendChild(s)
    })
  }
  const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model'
  await Promise.all([
    window.faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
  ])
  faceApiLoaded = true
}

export default function JoinExam() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const videoRef = useRef(null)

  const examIdFromLink = searchParams.get('exam') || ''
  const fromPortal = searchParams.get('from_portal') === '1'
  const portalStudentName = fromPortal ? (sessionStorage.getItem('student_name') || '') : ''
  const portalAttemptId = fromPortal ? (sessionStorage.getItem('portal_attempt_id') || '') : ''

  const [step, setStep] = useState(1)
  const [form, setForm] = useState({ fullName: portalStudentName })

  const [webcamActive, setWebcamActive] = useState(false)
  const [faceDetected, setFaceDetected] = useState(false)
  const [webcamStream, setWebcamStream] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [checkingWebcam, setCheckingWebcam] = useState(false)
  const [faceApiReady, setFaceApiReady] = useState(false)

  useEffect(() => {
    if (webcamActive && webcamStream && videoRef.current) {
      videoRef.current.srcObject = webcamStream
    }
  }, [webcamActive, webcamStream])

  const startWebcam = async () => {
    setCheckingWebcam(true)
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false
      })
      setWebcamStream(stream)
      setWebcamActive(true)
      try {
        await loadFaceApi()
        setFaceApiReady(true)
      } catch (e) {
        console.warn('FaceAPI failed, allowing bypass.')
        setFaceDetected(true)
      }
    } catch (err) {
      setError('Camera access denied or not found. Please enable permissions.')
    } finally {
      setCheckingWebcam(false)
    }
  }

  const stopWebcam = () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach(t => t.stop())
      setWebcamStream(null)
      setWebcamActive(false)
      setFaceDetected(false)
    }
  }

  useEffect(() => {
    if (!faceApiReady || !webcamActive) return
    let cancelled = false
    const runLoop = async () => {
      while (!cancelled) {
        if (videoRef.current && videoRef.current.readyState >= 2) {
          try {
            const detection = await window.faceapi.detectSingleFace(
              videoRef.current,
              new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })
            )
            if (!cancelled) setFaceDetected(!!detection)
          } catch (e) {}
        }
        await new Promise(r => setTimeout(r, 600))
      }
    }
    runLoop()
    return () => { cancelled = true }
  }, [faceApiReady, webcamActive])

  const handleDetailsSubmit = (e) => {
    e.preventDefault()
    if (!form.fullName.trim()) return setError('Enter your full name.')
    if (!examIdFromLink) return setError('Open the exam using the link your teacher shared.')
    setError('')
    setStep(3)
  }

  useEffect(() => {
    if (!examIdFromLink) return
    let mounted = true
    ;(async () => {
      try {
        const { data: exam, error: examErr } = await supabase
          .from('exams')
          .select('*')
          .eq('id', examIdFromLink)
          .maybeSingle()
        if (!mounted) return
        if (examErr || !exam) return setError('Invalid or expired exam link.')
        if (!exam.is_published) return setError('Exam is not published yet.')
        const now = new Date()
        if (exam.start_time) {
          const startAt = parseServerDate(exam.start_time)
          if (startAt && now < startAt) return setError('Exam has not started yet.')
        }
        if (exam.end_time && !exam.allow_late_submissions) {
          const endAt = parseServerDate(exam.end_time)
          if (endAt && now > endAt) return setError('This exam has already ended and can no longer be attempted.')
        }
        setError('')
      } catch (err) {
        if (!mounted) return
        setError('Could not validate exam. Try again later.')
      }
    })()
    return () => { mounted = false }
  }, [examIdFromLink])

  const handleStartExam = async (e) => {
    e.preventDefault()
    if (!faceDetected) return setError('Face not detected.')
    setLoading(true)
    setError('')

    if (fromPortal && portalAttemptId) {
      if (webcamStream) window.__examWebcamStream = webcamStream
      const startTime = sessionStorage.getItem('start_time') || new Date().toISOString()
      sessionStorage.setItem('exam_id', examIdFromLink)
      sessionStorage.setItem('start_time', startTime)
      sessionStorage.removeItem('portal_attempt_id')
      navigate(`/exam/${portalAttemptId}`)
      return
    }

    try {
      const fullName = form.fullName.trim()

      const { data: exam, error: examErr } = await supabase
        .from('exams')
        .select('*')
        .eq('id', examIdFromLink)
        .maybeSingle()

      if (examErr || !exam) throw new Error('Invalid or expired exam link.')
      if (!exam.is_published) throw new Error('Exam is not published yet.')
      const now = new Date()
      if (exam.start_time) {
        const startAt = parseServerDate(exam.start_time)
        if (startAt && now < startAt) throw new Error('Exam has not started yet.')
      }
      if (exam.end_time && !exam.allow_late_submissions) {
        const endAt = parseServerDate(exam.end_time)
        if (endAt && now > endAt) throw new Error('Exam has ended.')
      }

      let studentId
      const { data: existingStudent } = await supabase
        .from('students')
        .select('id')
        .eq('full_name', fullName)
        .maybeSingle()

      if (existingStudent) {
        studentId = existingStudent.id
      } else {
        const { data: newStudent, error: studentErr } = await supabase
          .from('students')
          .insert({
            full_name: fullName,
            portal_token: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random()).toString()
          })
          .select('id, portal_token')
          .single()
        if (studentErr || !newStudent) throw new Error('Could not register student. ' + (studentErr?.message || ''))
        studentId = newStudent.id
      }

      const { data: attemptCheck } = await supabase
        .from('student_exam_attempts')
        .select('*')
        .eq('exam_id', exam.id)
        .eq('student_id', studentId)
        .maybeSingle()

      if (attemptCheck?.is_submitted || attemptCheck?.submitted_at) {
        throw new Error('Exam already submitted.')
      }

      let attemptId = attemptCheck?.id
      let startTime = attemptCheck?.start_time

      if (!attemptId) {
        startTime = new Date().toISOString()
        const { data: newAttempt, error: attemptErr } = await supabase
          .from('student_exam_attempts')
          .insert({
            exam_id: exam.id,
            student_id: studentId,
            start_time: startTime,
            student_name: fullName,
          })
          .select('id, start_time')
          .single()

        if (attemptErr || !newAttempt) throw new Error('Could not create exam attempt. ' + (attemptErr?.message || ''))
        attemptId = newAttempt.id
        startTime = newAttempt.start_time
      } else if (!attemptCheck.student_name) {
        await supabase
          .from('student_exam_attempts')
          .update({ student_name: fullName })
          .eq('id', attemptId)
      }

      if (webcamStream) window.__examWebcamStream = webcamStream
      sessionStorage.setItem('student_name', fullName)
      sessionStorage.setItem('exam_id', exam.id)
      sessionStorage.setItem('start_time', startTime)

      navigate(`/exam/${attemptId}`)
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  const inputCls = 'w-full px-4 py-3 rounded-lg bg-white border-2 border-gray-200 text-gray-900 placeholder-gray-400 focus:border-a855f7 focus:outline-none transition-all font-medium'
  const totalSteps = fromPortal ? 2 : 3
  const portalToken = sessionStorage.getItem('portal_token')

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">Join Exam</h1>
          <button
            onClick={() => {
              if (fromPortal && portalToken) navigate(`/student/portal/${portalToken}`)
              else navigate('/')
            }}
            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold text-sm transition-colors"
          >
            ← Back
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">

        {/* STEP 1: RULES */}
        {step === 1 && (
          <div className="max-w-2xl mx-auto animate-in fade-in">
            <div className="bg-white rounded-lg border border-gray-200 p-6 sm:p-8 shadow-sm">
              
              {/* Step indicator */}
              <div className="mb-6">
                <span className="inline-block px-3 py-1 bg-purple-50 text-purple-700 text-xs font-bold rounded-full mb-3">
                  Step 1 of {totalSteps}
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold text-gray-900">Exam Rules</h2>
              </div>

              {fromPortal && portalStudentName && (
                <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                  <span className="font-semibold text-emerald-900">
                    Signed in as <span className="font-bold">{portalStudentName}</span>
                  </span>
                </div>
              )}

              {error && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3 font-semibold text-sm">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Rules List */}
              <div className="space-y-4 mb-8">
                <div className="flex gap-4 p-4 bg-purple-50 rounded-lg border border-purple-100">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-purple-600 text-white flex items-center justify-center font-bold text-sm">1</div>
                  <div>
                    <p className="text-gray-900 font-semibold">Keep your camera on</p>
                    <p className="text-sm text-gray-600 mt-1">You must have your camera turned on during the entire exam</p>
                  </div>
                </div>

                <div className="flex gap-4 p-4 bg-purple-50 rounded-lg border border-purple-100">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-purple-600 text-white flex items-center justify-center font-bold text-sm">2</div>
                  <div>
                    <p className="text-gray-900 font-semibold">Stay on the exam page</p>
                    <p className="text-sm text-gray-600 mt-1">Don't leave this page or switch to other apps while taking the exam</p>
                  </div>
                </div>

                <div className="flex gap-4 p-4 bg-purple-50 rounded-lg border border-purple-100">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-purple-600 text-white flex items-center justify-center font-bold text-sm">3</div>
                  <div>
                    <p className="text-gray-900 font-semibold">Answer all questions</p>
                    <p className="text-sm text-gray-600 mt-1">Do your best and answer as many questions as you can</p>
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  if (fromPortal) setStep(3)
                  else setStep(2)
                }}
                disabled={!!error}
                className="w-full py-3 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed font-bold text-white transition-colors"
              >
                I understand, let's continue →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: DETAILS (non-portal only) */}
        {step === 2 && !fromPortal && (
          <div className="max-w-2xl mx-auto animate-in fade-in">
            <div className="bg-white rounded-lg border border-gray-200 p-6 sm:p-8 shadow-sm">
              
              <div className="mb-6">
                <span className="inline-block px-3 py-1 bg-purple-50 text-purple-700 text-xs font-bold rounded-full mb-3">
                  Step 2 of 3
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold text-gray-900">Your Details</h2>
              </div>

              {error && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3 font-semibold text-sm">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleDetailsSubmit} className="space-y-5">
                <div>
                  <label className="block text-sm font-bold text-gray-900 mb-2">Full Name</label>
                  <input
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Enter your official name..."
                    className={inputCls}
                    required
                  />
                  <p className="text-xs text-gray-500 mt-2">Please use your real name as registered in school</p>
                </div>

                {!examIdFromLink && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm font-semibold">
                    Use the exam link your teacher shared to open this page
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!examIdFromLink}
                  className="w-full py-3 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed font-bold text-white transition-colors"
                >
                  Continue →
                </button>
              </form>

              <button
                onClick={() => setStep(1)}
                className="w-full mt-4 py-2 text-gray-600 hover:text-gray-900 font-semibold text-sm transition-colors"
              >
                Back to rules
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: CAMERA */}
        {step === 3 && (
          <div className="max-w-2xl mx-auto animate-in fade-in">
            <div className="bg-white rounded-lg border border-gray-200 p-6 sm:p-8 shadow-sm">
              
              <div className="mb-6">
                <span className="inline-block px-3 py-1 bg-purple-50 text-purple-700 text-xs font-bold rounded-full mb-3">
                  Step {fromPortal ? '2 of 2' : '3 of 3'}
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold text-gray-900">Camera Check</h2>
              </div>

              {fromPortal && portalStudentName && (
                <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                  <span className="font-semibold text-emerald-900">{portalStudentName}</span>
                </div>
              )}

              {error && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3 font-semibold text-sm">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!webcamActive ? (
                <div className="py-12 text-center">
                  <p className="text-gray-700 font-semibold mb-6">We need to check your camera before you start</p>
                  <button
                    onClick={startWebcam}
                    className="inline-block px-8 py-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold transition-colors"
                  >
                    {checkingWebcam ? 'Starting camera...' : 'Turn on Camera'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-6">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full aspect-video rounded-lg bg-black object-cover border-4 transition-all ${faceDetected ? 'border-emerald-500' : 'border-purple-300'}`}
                    />
                    
                    {faceDetected && (
                      <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-center gap-2 text-emerald-700 font-bold">
                        <Check className="w-5 h-5" />
                        Your face is detected ✓
                      </div>
                    )}
                  </div>

                  <button
                    onClick={handleStartExam}
                    disabled={!faceDetected || loading}
                    className="w-full py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold transition-colors"
                  >
                    {loading ? 'Starting Exam...' : 'Start Exam Now'}
                  </button>

                  <button
                    onClick={stopWebcam}
                    className="w-full mt-3 py-2 text-red-600 hover:text-red-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    Stop Camera
                  </button>

                  <button
                    onClick={() => {
                      if (fromPortal) setStep(1)
                      else setStep(2)
                    }}
                    className="w-full mt-4 py-2 text-gray-600 hover:text-gray-900 font-semibold text-sm transition-colors"
                  >
                    {fromPortal ? 'Back to rules' : 'Change name'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  )
}
