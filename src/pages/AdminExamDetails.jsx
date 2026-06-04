import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, FileText, Users, AlertCircle, ChevronRight, BookOpen, X
} from 'lucide-react'
import { supabase } from '../services/supabase'

export default function AdminExamDetails() {
  const { examId } = useParams()
  const navigate = useNavigate()
  const [exam, setExam] = useState(null)
  const [subject, setSubject] = useState(null)
  const [tutor, setTutor] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const init = async () => {
      try {
        const sessionData = await supabase.auth.getSession()
        const session = sessionData?.data?.session
        if (!session) { navigate('/teacher/login'); return }

        const [
          { data: examData, error: examErr },
          { data: attemptsData, error: attemptsErr }
        ] = await Promise.all([
          supabase.from('exams').select('*').eq('id', examId).single(),
          supabase.from('student_exam_attempts').select('*').eq('exam_id', examId)
        ])

        if (examErr) throw examErr
        if (attemptsErr) throw attemptsErr

        setExam(examData)
        setAttempts(attemptsData || [])

        // Fetch subject if exists
        if (examData.subject_id) {
          const { data: subjectData } = await supabase.from('subjects').select('*').eq('id', examData.subject_id).single()
          setSubject(subjectData)

          // Fetch tutor if subject exists
          if (subjectData?.teacher_id) {
            const { data: tutorData } = await supabase.from('teacher_profiles').select('*').eq('user_id', subjectData.teacher_id).single()
            setTutor(tutorData)
          }
        } else if (examData.teacher_id) {
          // Fetch tutor directly if no subject
          const { data: tutorData } = await supabase.from('teacher_profiles').select('*').eq('user_id', examData.teacher_id).single()
          setTutor(tutorData)
        }
      } catch (err) {
        setError(err.message || 'Failed to load exam details')
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [examId, navigate])

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8f9fc] gap-3">
        <div className="w-12 h-12 border-4 border-orange-100 border-t-[#f97316] rounded-full animate-spin" />
        <p className="text-sm text-gray-400 font-bold">Loading exam details…</p>
      </div>
    )
  }

  if (!exam) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8f9fc] p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-400 flex items-center justify-center mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <p className="text-[#1a2744] font-black text-xl">{error || 'Exam not found'}</p>
        <button onClick={() => navigate('/admin')}
          className="mt-5 px-6 py-3 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-sm transition-all">
          Return to Dashboard
        </button>
      </div>
    )
  }

  const card = 'bg-white rounded-2xl shadow-sm border border-gray-200'
  const isAssignment = exam.assessment_type === 'assignment'

  return (
    <div className="min-h-screen bg-[#f8f9fc] antialiased text-slate-800 pb-20">

      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-6xl mx-auto px-6 h-20 flex items-center gap-4">
          <button onClick={() => navigate('/admin')}
            className="p-2.5 rounded-xl border border-gray-200 hover:border-orange-300 bg-white hover:bg-orange-50 text-gray-500 hover:text-orange-600 transition-all">
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-black text-[#1a2744] tracking-tight">{isAssignment ? 'Assignment' : 'Exam'} Details</h1>
            <p className="text-xs text-gray-400 font-medium mt-0.5">Overview and performance summary</p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-8 space-y-6">

        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-100 flex gap-3 text-red-800 text-sm font-bold items-center">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError('')} className="p-1 hover:bg-red-100 rounded-lg">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Exam Info */}
        <div className={`${card} p-6`}>
          <h2 className="text-base font-black text-[#1a2744] mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#f97316]" /> {isAssignment ? 'Assignment' : 'Exam'} Information
          </h2>
          <div className="space-y-3">
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Title</span>
              <span className="text-sm font-bold text-[#1a2744]">{exam.title || 'Untitled'}</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Type</span>
              <span className="text-sm font-bold text-[#1a2744]">{isAssignment ? 'Assignment' : 'Exam'}</span>
            </div>
            {subject && (
              <div className="flex items-start gap-2">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Subject</span>
                <span className="text-sm font-bold text-[#1a2744]">{subject.name}</span>
              </div>
            )}
            {tutor && (
              <div className="flex items-start gap-2">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Tutor</span>
                <span className="text-sm font-bold text-[#1a2744]">{tutor.full_name || tutor.email || 'Not assigned'}</span>
              </div>
            )}
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Status</span>
              <span className={`text-sm font-bold ${exam.is_published ? 'text-green-600' : 'text-gray-400'}`}>
                {exam.is_published ? 'Published' : 'Draft'}
              </span>
            </div>
            {exam.duration_minutes && (
              <div className="flex items-start gap-2">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Duration</span>
                <span className="text-sm font-bold text-[#1a2744]">{exam.duration_minutes} minutes</span>
              </div>
            )}
            {exam.total_marks && (
              <div className="flex items-start gap-2">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Total Marks</span>
                <span className="text-sm font-bold text-[#1a2744]">{exam.total_marks}</span>
              </div>
            )}
          </div>
        </div>

        {/* Attempts */}
        <div className={card}>
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-base font-black text-[#1a2744]">Student Attempts</h2>
            <span className="text-xs font-bold text-gray-400">{attempts.length} total</span>
          </div>
          {attempts.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No attempts yet.</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {attempts.map((attempt, index) => (
                <div key={attempt.id} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{index + 1}. {attempt.student_name || 'Student'}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {attempt.is_submitted ? (
                        <span className="text-green-600 font-bold">Submitted</span>
                      ) : (
                        <span className="text-gray-400">In progress</span>
                      )}
                      {attempt.submitted_at && ` · ${new Date(attempt.submitted_at).toLocaleDateString()}`}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
