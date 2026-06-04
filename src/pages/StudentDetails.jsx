import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Users, FileText, BookOpen, BookMarked, AlertCircle, ChevronRight, GraduationCap, X
} from 'lucide-react'
import { supabase } from '../services/supabase'

export default function StudentDetails() {
  const { studentId } = useParams()
  const navigate = useNavigate()
  const [student, setStudent] = useState(null)
  const [examCount, setExamCount] = useState(0)
  const [assignmentCount, setAssignmentCount] = useState(0)
  const [subjects, setSubjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const init = async () => {
      try {
        const sessionData = await supabase.auth.getSession()
        const session = sessionData?.data?.session
        if (!session) { navigate('/teacher/login'); return }

        const [
          { data: studentData, error: studentErr },
          { data: attemptsData, error: attemptsErr },
          { data: examsData, error: examsErr },
          { data: subjectAssignmentsData, error: subjectAssignmentsErr }
        ] = await Promise.all([
          supabase.from('students').select('*').eq('id', studentId).single(),
          supabase.from('student_exam_attempts').select('*').eq('student_id', studentId),
          supabase.from('exams').select('*'),
          supabase.from('subject_students').select('*').eq('student_id', studentId)
        ])

        if (studentErr) throw studentErr
        if (attemptsErr) throw attemptsErr
        if (examsErr) throw examsErr
        if (subjectAssignmentsErr) throw subjectAssignmentsErr

        setStudent(studentData)

        const examAttempts = (attemptsData || []).filter(a => {
          const exam = examsData?.find(e => e.id === a.exam_id)
          return exam && exam.assessment_type !== 'assignment'
        })
        const assignmentAttempts = (attemptsData || []).filter(a => {
          const exam = examsData?.find(e => e.id === a.exam_id)
          return exam && exam.assessment_type === 'assignment'
        })

        setExamCount(examAttempts.length)
        setAssignmentCount(assignmentAttempts.length)

        if (subjectAssignmentsData?.length > 0) {
          const subjectIds = subjectAssignmentsData.map(sa => sa.subject_id)
          const { data: subjectsData, error: subjectsErr } = await supabase.from('subjects').select('*').in('id', subjectIds)
          if (subjectsErr) throw subjectsErr

          const subjectsWithTutors = await Promise.all(
            (subjectsData || []).map(async (subject) => {
              let tutor = null
              if (subject.teacher_id) {
                const { data: tutorData } = await supabase.from('teacher_profiles').select('*').eq('user_id', subject.teacher_id).single()
                tutor = tutorData
              }
              return { ...subject, tutor }
            })
          )
          setSubjects(subjectsWithTutors)
        }
      } catch (err) {
        setError(err.message || 'Failed to load student details')
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [studentId, navigate])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-gray-200 border-t-[#f97316] rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-sm text-gray-500 font-medium">Loading...</p>
        </div>
      </div>
    )
  }

  if (!student) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4 text-center">
        <AlertCircle className="w-12 h-12 text-red-400 mb-3" />
        <p className="text-lg font-semibold text-gray-800 mb-4">{error || 'Student not found'}</p>
        <button onClick={() => navigate('/admin')}
          className="px-4 py-2 rounded-lg bg-[#f97316] hover:bg-orange-600 text-white font-semibold text-sm transition">
          Go back
        </button>
      </div>
    )
  }

  const statBlocks = [
    { label: 'Exams', value: examCount, icon: BookOpen, bg: 'bg-[#1a2744]' },
    { label: 'Assignments', value: assignmentCount, icon: BookMarked, bg: 'bg-[#f97316]' },
    { label: 'Subjects', value: subjects.length, icon: GraduationCap, bg: 'bg-[#1a2744]' },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => navigate('/admin')}
            className="p-2 rounded-lg border border-gray-200 hover:border-[#f97316] bg-white hover:bg-orange-50 text-gray-600 hover:text-[#f97316] transition">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-[#1a2744]">Student Details</h1>
            <p className="text-xs text-gray-500 mt-0.5">{student.full_name}</p>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex gap-3 text-red-700 text-sm font-medium">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError('')} className="hover:text-red-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Student Info */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-[#f97316]" />
            <h2 className="font-semibold text-gray-900 text-sm">Student Information</h2>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Name</span>
              <span className="font-medium text-gray-900">{student.full_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Admission Code</span>
              <span className="font-mono font-medium text-gray-900 bg-gray-100 px-2 py-0.5 rounded">
                {student.admission_number || '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Level</span>
              <span className="font-medium text-gray-900">{student.level || '—'}</span>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {statBlocks.map((s, i) => {
            const Icon = s.icon
            return (
              <div key={i} className={`${s.bg} rounded-lg p-4 text-white`}>
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-xs font-semibold text-white/80 uppercase tracking-wide">{s.label}</p>
                    <p className="text-2xl font-bold mt-1">{s.value}</p>
                  </div>
                  <Icon className="w-8 h-8 opacity-20" />
                </div>
              </div>
            )
          })}
        </div>

        {/* Subjects */}
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#f97316]" />
            <h2 className="font-semibold text-gray-900 text-sm">Enrolled Subjects</h2>
          </div>
          {subjects.length === 0 ? (
            <div className="p-6 text-center text-sm text-gray-500">No subjects</div>
          ) : (
            <div className="divide-y divide-gray-200">
              {subjects.map(subject => (
                <button key={subject.id} onClick={() => navigate(`/admin/subject/${subject.id}`)}
                  className="w-full px-4 py-3 hover:bg-orange-50 transition text-left flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 text-sm">{subject.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Tutor: {subject.tutor?.full_name || subject.tutor?.email || '—'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Report */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="w-4 h-4 text-[#f97316]" />
            <h2 className="font-semibold text-gray-900 text-sm">Performance Report</h2>
          </div>
          <p className="text-xs text-gray-600 mb-4">
            {examCount === 0 && assignmentCount === 0
              ? 'No assessments completed yet'
              : 'View detailed performance metrics'}
          </p>
          <button
            onClick={() => navigate(`/admin/student/${studentId}/report`)}
            disabled={examCount === 0 && assignmentCount === 0}
            className="px-4 py-2 rounded-lg bg-[#f97316] hover:bg-orange-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold text-xs transition inline-flex items-center gap-2">
            <FileText className="w-3.5 h-3.5" /> View Report
          </button>
        </div>
      </div>
    </div>
  )
}
