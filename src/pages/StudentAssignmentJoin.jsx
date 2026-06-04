import React, { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import { studentService, formatSupabaseError, supabase } from '../services/supabase'
import { parseServerDate } from '../utils/helpers'

export default function StudentAssignmentJoin() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const examIdFromLink = searchParams.get('exam') || ''

  const [fullName, setFullName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Validate assignment link on load and show time/publish errors early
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
        if (examErr || !exam) return setError('Invalid or expired assignment link.')
        if (!exam.is_published) return setError('Assignment is not published yet.')

        const now = new Date()
        if (exam.start_time) {
          const startAt = parseServerDate(exam.start_time)
          console.debug('AssignmentJoin: start_time raw=', exam.start_time, 'parsed=', startAt, 'now=', now)
          if (startAt && now < startAt) return setError('Assignment has not started yet.')
        }
        if (exam.end_time && !exam.allow_late_submissions) {
          const endAt = parseServerDate(exam.end_time)
          if (endAt && now > endAt) return setError('This assignment is past its deadline and can no longer be submitted.')
        }

        setError('')
      } catch (err) {
        if (!mounted) return
        setError('Could not validate assignment. Try again later.')
      }
    })()
    return () => { mounted = false }
  }, [examIdFromLink])

  const inputCls =
    'w-full px-4 py-3 rounded-xl bg-white border-2 border-gray-200 text-black ' +
    'focus:border-emerald-500 focus:outline-none transition-all font-medium'

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!fullName.trim()) {
      setError('Enter your full name.')
      return
    }
    if (!examIdFromLink) {
      setError('Open the assignment using the link your teacher shared.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const { attemptId, examId, startTime, studentName } = await studentService.startAttempt(
        examIdFromLink,
        fullName.trim()
      )

      sessionStorage.setItem('student_name', studentName)
      sessionStorage.setItem('exam_id', examId)
      sessionStorage.setItem('attempt_id', attemptId)
      sessionStorage.setItem('start_time', startTime)

      navigate(`/assignment/take/${attemptId}`)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not open assignment'))
      setLoading(false)
    }
  }

  return (
    <div className="page-shell min-h-screen bg-gray-50 text-black antialiased">
      <div className="border-b border-emerald-100 sticky top-0 z-40 bg-white/90 backdrop-blur-md shadow-sm">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <h1 className="text-lg sm:text-xl font-extrabold text-black">TutorsSuite</h1>
          <button
            onClick={() => navigate('/')}
            className="text-gray-500 font-semibold text-xs sm:text-sm shrink-0"
          >
            ← Go back
          </button>
        </div>
      </div>

      <div className="max-w-xl mx-auto px-3 sm:px-6 py-8 sm:py-12">
        <div className="rounded-2xl sm:rounded-3xl bg-white border border-emerald-100 p-4 sm:p-8 shadow-sm">
          <div className="text-center mb-6">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full">
              Assignment
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold mt-3 text-black">Open assignment</h2>
            <p className="text-sm text-gray-500 mt-2">
              Enter your name to begin.
            </p>
          </div>

          <div className="space-y-3 mb-6">
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center">1</span>
              <p className="text-gray-800 font-medium leading-relaxed">Complete the assignment before the deadline</p>
            </div>
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center">2</span>
              <p className="text-gray-800 font-medium leading-relaxed">Answer all questions to the best of your ability</p>
            </div>
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center">3</span>
              <p className="text-gray-800 font-medium leading-relaxed">Submit your work when you are finished</p>
            </div>
          </div>

          {error && (
            <div className="mb-5 p-4 bg-red-50 border border-red-100 text-red-600 rounded-xl flex items-center gap-2 font-bold text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">Full name</label>
              <input
                type="text"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="Enter your name..."
                className={inputCls}
                required
              />
            </div>
            {!examIdFromLink && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold">
                Use the assignment link from your teacher to open this page.
              </div>
            )}
                <button
              type="submit"
              disabled={!examIdFromLink || loading || !!error}
              className="w-full py-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-100 disabled:opacity-50"
            >
              {loading ? 'Opening…' : 'Start assignment →'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
