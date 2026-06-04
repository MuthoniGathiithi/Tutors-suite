import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Printer, AlertCircle, X
} from 'lucide-react'
import { supabase, formatSupabaseError } from '../services/supabase'

export default function StudentReport() {
  const { studentId: urlStudentId } = useParams()
  const navigate = useNavigate()
  const [student, setStudent] = useState(null)
  const [attempts, setAttempts] = useState([])
  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    const init = async () => {
      try {
        // Removed authentication requirement - allow viewing report without login
        // const sessionData = await supabase.auth.getSession()
        // const session = sessionData?.data?.session

        // if (!session) {
        //   navigate('/teacher/login')
        //   return
        // }

        // const ALLOWED_ADMIN_EMAIL = 'gathiithijoyce74@gmail.com'
        // if (session.user?.email?.toLowerCase().trim() === ALLOWED_ADMIN_EMAIL) {
        //   setIsAdmin(true)
        // }

        // Use student ID from sessionStorage if URL param is missing (after admission code login)
        const studentId = urlStudentId || sessionStorage.getItem('student_id')

        // Validate studentId before making queries
        if (!studentId) {
          setError('Student ID is required')
          setLoading(false)
          return
        }

        const [{ data: studentData, error: studentErr }, { data: attemptsData, error: attemptsErr }, { data: examsData, error: examsErr }] = await Promise.all([
          supabase.from('students').select('*').eq('id', studentId).single(),
          supabase.from('student_exam_attempts').select('*').eq('student_id', studentId),
          supabase.from('exams').select('*')
        ])

        if (studentErr) throw studentErr
        if (attemptsErr) throw attemptsErr
        if (examsErr) throw examsErr

        setStudent(studentData)
        setAttempts((attemptsData || []).sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at)))
        setExams(examsData || [])
      } catch (err) {
        setError(formatSupabaseError(err, 'Failed to load student report'))
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [urlStudentId, navigate])

  const getMarks = (attempt) => {
    if (!attempt.marks_awarded || typeof attempt.marks_awarded !== 'object') return 0
    const values = Object.values(attempt.marks_awarded)
    return values.length > 0 ? values.reduce((s, n) => s + (Number(n) || 0), 0) : 0
  }

  const examAttempts = attempts.filter(a => {
    const exam = exams.find(e => e.id === a.exam_id)
    return exam && exam.assessment_type !== 'assignment'
  })

  const assignmentAttempts = attempts.filter(a => {
    const exam = exams.find(e => e.id === a.exam_id)
    return exam && exam.assessment_type === 'assignment'
  })

  const handlePrint = () => {
    window.print()
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <div className="w-12 h-12 border-4 border-gray-300 border-t-[#f97316] rounded-full animate-spin" />
      </div>
    )
  }

  if (!student) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-6 text-center">
        <div className="w-16 h-16 rounded-lg bg-red-50 text-red-500 flex items-center justify-center mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <p className="text-gray-900 font-bold text-lg mb-1">{error || 'Student not found'}</p>
        <button
          onClick={() => navigate('/')}
          className="mt-4 px-6 py-2 rounded-lg bg-[#1a2744] hover:bg-[#0f1829] text-white font-semibold text-sm transition"
        >
          Back to Home
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white print:bg-white">
      
      {/* Screen-only Header */}
      <div className="print:hidden bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <button
            onClick={() => navigate('/')}
            className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-[#f97316] transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1a2744] hover:bg-[#0f1829] text-white font-semibold text-sm transition"
          >
            <Printer className="w-4 h-4" /> Print / PDF
          </button>
        </div>
      </div>

      {/* Report Content - Print Optimized */}
      <div className="max-w-5xl mx-auto px-6 sm:px-8 py-12 print:py-6 print:px-8">

        {error && (
          <div className="print:hidden p-4 rounded-lg bg-red-50 border border-red-200 flex gap-3 text-red-700 text-sm font-semibold items-center mb-6">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError('')} className="hover:text-red-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Report Header */}
        <div className="border-b-2 border-[#1a2744] pb-8 mb-8 text-center">
          <div className="mb-6">
            <img
              public="/rbl-logo.jpeg"
              alt="Institution Logo"
              className="h-24 mx-auto object-contain"
              onError={(e) => { e.target.style.display = 'none' }}
            />
          </div>
          <h1 className="text-3xl font-bold text-[#1a2744] mb-2">Academic Performance Report</h1>
          <p className="text-sm text-gray-600">Official Student Assessment Record</p>
          
          <div className="grid grid-cols-2 gap-8 mt-8">
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2">Student Name</p>
              <p className="text-lg font-semibold text-gray-900">{student.full_name}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-2">Admission Code</p>
              <p className="text-lg font-mono font-semibold text-gray-900">{student.admission_number || '—'}</p>
            </div>
          </div>

          <div className="mt-6 text-xs text-gray-600 flex gap-6">
            <span>Report Generated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
          </div>
        </div>

        {/* Exams Section */}
        <div className="mb-12">
          <h2 className="text-lg font-bold text-[#1a2744] mb-4 uppercase tracking-wide pb-2 border-b border-gray-300">Exams</h2>
          
          {examAttempts.length === 0 ? (
            <div className="py-8 text-center text-gray-600 text-sm bg-gray-50 rounded-lg">
              No exams completed
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="text-left py-3 px-4 font-bold text-gray-900 text-sm border-b-2 border-gray-300">Exam Title</th>
                    <th className="text-center py-3 px-4 font-bold text-gray-900 text-sm border-b-2 border-gray-300">Marks</th>
                    <th className="text-right py-3 px-4 font-bold text-gray-900 text-sm border-b-2 border-gray-300">Date Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {examAttempts.map((attempt, idx) => {
                    const exam = exams.find(e => e.id === attempt.exam_id)
                    if (!exam) return null
                    const marks = getMarks(attempt)
                    return (
                      <tr key={attempt.id} className={`border-b border-gray-200 ${idx % 2 === 0 ? 'bg-gray-50' : 'bg-white'}`}>
                        <td className="py-3 px-4 text-sm text-gray-900 font-medium">{exam.title}</td>
                        <td className="py-3 px-4 text-center text-sm font-bold text-[#f97316]">{marks}</td>
                        <td className="py-3 px-4 text-right text-sm text-gray-600">
                          {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleDateString() : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Assignments Section */}
        <div className="mb-12">
          <h2 className="text-lg font-bold text-[#1a2744] mb-4 uppercase tracking-wide pb-2 border-b border-gray-300">Assignments</h2>
          
          {assignmentAttempts.length === 0 ? (
            <div className="py-8 text-center text-gray-600 text-sm bg-gray-50 rounded-lg">
              No assignments completed
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="text-left py-3 px-4 font-bold text-gray-900 text-sm border-b-2 border-gray-300">Assignment Title</th>
                    <th className="text-center py-3 px-4 font-bold text-gray-900 text-sm border-b-2 border-gray-300">Marks</th>
                    <th className="text-right py-3 px-4 font-bold text-gray-900 text-sm border-b-2 border-gray-300">Date Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentAttempts.map((attempt, idx) => {
                    const exam = exams.find(e => e.id === attempt.exam_id)
                    if (!exam) return null
                    const marks = getMarks(attempt)
                    return (
                      <tr key={attempt.id} className={`border-b border-gray-200 ${idx % 2 === 0 ? 'bg-gray-50' : 'bg-white'}`}>
                        <td className="py-3 px-4 text-sm text-gray-900 font-medium">{exam.title}</td>
                        <td className="py-3 px-4 text-center text-sm font-bold text-[#1a2744]">{marks}</td>
                        <td className="py-3 px-4 text-right text-sm text-gray-600">
                          {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleDateString() : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-300 pt-6 text-center text-xs text-gray-500">
          <p>This is an official academic performance report. For inquiries, contact your institution.</p>
        </div>

      </div>

      {/* Print Styles */}
      <style>{`
        @media print {
          * {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body {
            margin: 0;
            padding: 0;
            background: white;
          }
          .print\\:hidden {
            display: none !important;
          }
          .print\\:bg-white {
            background-color: white;
          }
        }
      `}</style>

    </div>
  )
}
