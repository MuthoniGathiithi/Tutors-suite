import React, { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AlertCircle, FileText } from 'lucide-react'
import {
  studentService,
  examService,
  questionService,
  formatSupabaseError,
  supabase
} from '../services/supabase'

function idKey(id) {
  return id == null ? '' : String(id)
}

export default function StudentPortalBooklet() {
  const { token, attemptId } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [notReleased, setNotReleased] = useState(false)
  const [error, setError] = useState('')
  const [exam, setExam] = useState(null)
  const [attempt, setAttempt] = useState(null)
  const [answers, setAnswers] = useState([])

  useEffect(() => {
    loadPortalBooklet()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, attemptId])

  const loadPortalBooklet = async () => {
    setLoading(true)
    try {
      if (!token) throw new Error('Invalid portal link.')

      const { data: studentRow, error: studentErr } = await supabase
        .from('students')
        .select('*')
        .eq('portal_token', token)
        .maybeSingle()
      if (studentErr) throw studentErr
      if (!studentRow) {
        setError('Invalid portal token.')
        setLoading(false)
        return
      }

      // Ensure results have been released and fetch attempt
      const data = await studentService.getMyResult(attemptId)
      if (!data) {
        setNotReleased(true)
        setLoading(false)
        return
      }

      // Ensure this attempt belongs to the student for this portal
      if (data.student_id && String(data.student_id) !== String(studentRow.id)) {
        setError('This booklet does not belong to this portal.')
        setLoading(false)
        return
      }

      const [examData, questions, savedAnswers] = await Promise.all([
        examService.getExamById(data.exam_id),
        questionService.getQuestions(data.exam_id),
        studentService.getAnswers(attemptId)
      ])

      const answerMap = {}
      ;(savedAnswers || []).forEach(a => {
        if (a.question_id) answerMap[a.question_id] = a.answer_text ?? ''
      })

      const marks = data.marks_awarded && typeof data.marks_awarded === 'object' ? data.marks_awarded : {}
      const comments =
        data.question_comments && typeof data.question_comments === 'object'
          ? data.question_comments
          : {}
      const drawings =
        data.question_drawings && typeof data.question_drawings === 'object'
          ? data.question_drawings
          : {}

      const enriched = (questions || []).map((q, idx) => ({
        question_id: q.id,
        question_text: q.question_text || '(No question text)',
        max_marks: Number(q.marks) || 0,
        order_number: q.order_number ?? idx + 1,
        image_url: q.image_url || null,
        student_answer: answerMap[q.id] ?? '',
        marks_awarded: marks[idKey(q.id)] ?? marks[q.id] ?? '',
        question_comment: comments[idKey(q.id)] ?? comments[q.id] ?? '',
        question_drawing: drawings[idKey(q.id)] ?? drawings[q.id] ?? null
      }))

      enriched.sort((a, b) => a.order_number - b.order_number)

      setAttempt(data)
      setExam(examData)
      setAnswers(enriched)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load booklet'))
    } finally {
      setLoading(false)
    }
  }

  const totalAwarded = useMemo(
    () => answers.reduce((sum, a) => sum + (Number(a.marks_awarded) || 0), 0),
    [answers]
  )
  const examTotal = exam?.total_marks || answers.reduce((s, a) => s + a.max_marks, 0) || 100
  const pct = examTotal > 0 ? ((totalAwarded / examTotal) * 100).toFixed(1) : 0

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#d6d4cc]">
        <div className="w-8 h-8 border-2 border-purple-100 border-t-purple-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (notReleased) {
    return (
      <div className="page-shell min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="card max-w-md w-full text-center">
          <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-gray-900">Results not available yet</h1>
          <p className="text-gray-500 mt-3">Your results haven&apos;t been released yet by your teacher. Check back later.</p>
          <button onClick={() => navigate('/')} className="btn btn-primary w-full mt-8" style={{ justifyContent: 'center' }}>Back to home</button>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="page-shell min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="card max-w-md w-full text-center">
          <p className="text-red-600 font-semibold">{error}</p>
          <button onClick={() => navigate('/')} className="btn btn-primary w-full mt-6">Back to home</button>
        </div>
      </div>
    )
  }

  return (
    <div className="page-shell min-h-screen bg-[#d6d4cc]">
      <div className="bg-purple-700 text-white text-center py-3 px-4 text-sm font-semibold">
        This is your marked script. Results released by your teacher.
      </div>

      <div className="max-w-5xl mx-auto px-2 sm:px-8 py-4 sm:py-8 overflow-hidden">
        <div className="bg-white shadow-[0_4px_24px_rgba(0,0,0,0.18)] overflow-hidden">
          <div className="border-b-[3px] border-gray-800 px-4 sm:px-10 pt-6 sm:pt-8 pb-4 sm:pb-6">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-gray-400 mb-1">
                  {exam?.assessment_type === 'assignment' ? 'Assignment Booklet' : 'Examination Booklet'}
                </p>
                <h1 className="text-xl sm:text-2xl font-bold text-gray-900 leading-tight mb-4">{exam?.title}</h1>
                <table className="text-sm border-collapse">
                  <tbody>
                    <tr>
                      <td className="text-gray-400 pr-8 py-0.5 font-medium">Candidate</td>
                      <td className="font-semibold text-gray-900 py-0.5">{attempt?.student_name || 'Student'}</td>
                    </tr>
                    <tr>
                      <td className="text-gray-400 pr-8 py-0.5 font-medium">Total questions</td>
                      <td className="font-semibold text-gray-900 py-0.5">{answers.length}</td>
                    </tr>
                    <tr>
                      <td className="text-gray-400 pr-8 py-0.5 font-medium">Submitted</td>
                      <td className="font-semibold text-gray-900 py-0.5">{attempt?.submitted_at ? new Date(attempt.submitted_at).toLocaleString() : '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex-shrink-0 border-2 border-gray-800 w-full sm:w-32 text-center pt-2 pb-3">
                <p className="text-[9px] uppercase tracking-widest font-bold text-gray-400 mb-1">Total marks</p>
                <p className="text-3xl font-black text-gray-900 leading-none">{totalAwarded}</p>
                <div className="border-t border-gray-300 mt-2 pt-1">
                  <p className="text-xs text-gray-400">out of {examTotal}</p>
                  <p className="text-2xl font-black text-purple-600 mt-1">{pct}%</p>
                </div>
              </div>
            </div>
          </div>

          {answers.length === 0 ? (
            <div className="px-10 py-16 text-center text-gray-400">
              <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="font-semibold">No questions found.</p>
            </div>
          ) : (
            answers.map((answer, idx) => {
              const isLast = idx === answers.length - 1
              const awarded = answer.marks_awarded
              return (
                <div key={answer.question_id} className={`px-4 sm:px-10 py-4 sm:py-6 ${!isLast ? 'border-b border-gray-200' : ''} overflow-hidden`}>
                  <div className="flex gap-3 mb-4">
                    <span className="text-sm font-bold text-gray-400 w-6 flex-shrink-0">{idx + 1}.</span>
                    <div className="flex-1 min-w-0 overflow-hidden">
                      {answer.image_url && (
                        <img
                          src={answer.image_url}
                          alt="Question image"
                          className="rounded-xl max-w-full mb-4 border border-gray-200 object-contain max-h-64"
                          onError={e => {
                            console.error('StudentPortalBooklet question image failed:', answer.image_url)
                            e.target.style.display = 'none'
                          }}
                          onLoad={e => { e.target.style.display = 'block' }}
                        />
                      )}
                      <p
                        className="text-sm font-semibold text-gray-900 leading-relaxed whitespace-pre-wrap break-words w-full"
                        dangerouslySetInnerHTML={{
                          __html: (() => {
                            let qText = answer.question_text || ''
                            // Remove inline markdown that exactly matches the answer.image_url to avoid duplicates
                            if (answer.image_url) {
                              const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                              const re = new RegExp('!\\[[^\\]]*\\]\\(' + esc(answer.image_url) + '\\)', 'g')
                              qText = qText.replace(re, '')
                            }
                            return (qText || '').replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="rounded-xl max-w-full mb-2 border border-gray-200 object-contain max-h-64" onerror="this.style.display=\'none\'" onload="this.style.display=\'block\'" />') || ''
                          })()
                        }}
                      />
                    </div>
                  </div>

                  <div className="ml-0 sm:ml-9 min-w-0 overflow-hidden">
                    <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-gray-400 mb-1.5">Your answer</p>

                    {/*
                      FIX 3: Render student answer with full image markdown support.
                      Previously this was a plain <p> tag which showed raw markdown
                      text instead of images. Now we use dangerouslySetInnerHTML with
                      the same image-substitution regex used in StudentResults.jsx and
                      ExamBooklet — so uploaded images and drawing canvas output
                      (stored as "![Drawing](data:image/png;base64,...)" in answer text)
                      are rendered as actual <img> elements.
                    */}
                    <div className="border border-gray-200 bg-[#fafaf9] px-4 py-3 min-h-[3.5rem] relative w-full min-w-0 overflow-hidden">
                      {answer.student_answer ? (
                        <div className="relative">
                          {/* Student answer text with embedded image markdown rendered as images */}
                          <div
                            className="text-sm text-gray-800 whitespace-pre-wrap break-words overflow-wrap-anywhere max-w-full"
                            dangerouslySetInnerHTML={{
                              __html: String(answer.student_answer || '')
                                .replace(
                                  /!\[([^\]]*)\]\(([^)]+)\)/g,
                                  '<img src="$2" alt="$1" class="rounded-lg max-w-full mt-2 mb-2 border border-gray-200 object-contain max-h-48" onerror="this.style.display=\'none\'" />'
                                )
                                .replace(/\n/g, '<br/>')
                            }}
                          />

                          {/*
                            Overlay the tutor's red-pen drawing on top of the
                            student answer. Display at natural size to match
                            tutor's view exactly without CSS scaling.
                          */}
                          {answer.question_drawing && (
                            <img
                              src={answer.question_drawing}
                              alt="Teacher's annotation"
                              className="absolute top-0 left-0 pointer-events-none"
                              style={{ width: 'auto', height: 'auto', maxWidth: '100%' }}
                              onError={e => {
                                console.error('Teacher annotation failed to load:', answer.question_drawing?.slice(0, 60))
                                e.target.style.display = 'none'
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <p className="text-sm italic text-gray-400">No answer provided.</p>
                      )}
                    </div>

                    <p className="mt-3 text-sm font-bold text-gray-700">Marks: <span className="text-purple-700">{awarded === '' || awarded == null ? '—' : awarded}</span><span className="text-gray-400 font-semibold"> / {answer.max_marks}</span></p>

                    

                    {answer.question_comment && (
                      <blockquote className="mt-3 pl-4 border-l-4 border-purple-400 text-sm text-gray-700 italic bg-purple-50/50 py-2 pr-3 rounded-r-lg">{answer.question_comment}</blockquote>
                    )}
                  </div>
                </div>
              )
            })
          )}

          {answers.length > 0 && (
            <div className="border-t-[3px] border-gray-800 px-4 sm:px-10 py-4 sm:py-5">
              <p className="text-[10px] uppercase tracking-[0.2em] text-gray-400 font-bold">Total marks awarded</p>
              <p className="text-2xl font-black text-gray-900 mt-1">{totalAwarded}<span className="text-base font-semibold text-gray-400"> / {examTotal}</span><span className="ml-3 text-base font-bold text-purple-600">{pct}%</span></p>
            </div>
          )}

          {/* Student Feedback Section */}
          {attempt?.exam_feedback && (
            <div className="border-t border-gray-200 px-4 sm:px-10 py-4 sm:py-6 bg-gray-50">
              <p className="text-[10px] uppercase tracking-[0.2em] text-gray-400 font-bold mb-2">Your Feedback</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap break-words overflow-wrap-anywhere max-w-full">{attempt.exam_feedback}</p>
            </div>
          )}
        </div>

        <div className="text-center mt-8">
          <button onClick={() => navigate('/')} className="btn btn-primary px-8" style={{ justifyContent: 'center' }}>Back to home</button>
        </div>
      </div>
    </div>
  )
}