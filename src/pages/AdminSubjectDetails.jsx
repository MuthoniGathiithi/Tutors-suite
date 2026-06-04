import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, BookOpen, BookMarked, Users, FileText, AlertCircle, ChevronRight, X,
  Video, Link as LinkIcon
} from 'lucide-react'
import { supabase } from '../services/supabase'

export default function AdminSubjectDetails() {
  const { subjectId } = useParams()
  const navigate = useNavigate()
  const [subject, setSubject] = useState(null)
  const [tutor, setTutor] = useState(null)
  const [exams, setExams] = useState([])
  const [assignments, setAssignments] = useState([])
  const [students, setStudents] = useState([])
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const init = async () => {
      try {
        const sessionData = await supabase.auth.getSession()
        const session = sessionData?.data?.session
        if (!session) { navigate('/teacher/login'); return }

        const [
          { data: subjectData, error: subjectErr },
          { data: examsData, error: examsErr },
          { data: subjectStudentsData, error: subjectStudentsErr },
          { data: tutorAssignmentsData, error: tutorAssignmentsErr },
          { data: notesData, error: notesErr }
        ] = await Promise.all([
          supabase.from('subjects').select('*').eq('id', subjectId).single(),
          supabase.from('exams').select('*').eq('subject_id', subjectId),
          supabase.from('subject_students').select('*').eq('subject_id', subjectId),
          supabase.from('student_teacher_assignments').select('*'),
          supabase.from('subject_notes').select('*').eq('subject_id', subjectId)
        ])

        if (subjectErr) throw subjectErr
        if (examsErr) throw examsErr
        if (subjectStudentsErr) throw subjectStudentsErr
        if (tutorAssignmentsErr) throw tutorAssignmentsErr

        setSubject(subjectData)
        setNotes(notesData || [])

        if (subjectData.teacher_id) {
          const { data: tutorData } = await supabase.from('teacher_profiles').select('*').eq('user_id', subjectData.teacher_id).single()
          setTutor(tutorData)
        }

        setExams((examsData || []).filter(e => e.assessment_type !== 'assignment'))
        setAssignments((examsData || []).filter(e => e.assessment_type === 'assignment'))

        // Get students only from subject_students (subject-specific enrollment)
        const studentIds = new Set()

        // From direct subject enrollment
        if (subjectStudentsData?.length > 0) {
          subjectStudentsData.forEach(sa => studentIds.add(sa.student_id))
        }

        if (studentIds.size > 0) {
          const { data: studentsData } = await supabase.from('students').select('*').in('id', Array.from(studentIds))
          setStudents(studentsData || [])
        }
      } catch (err) {
        setError(err.message || 'Failed to load subject details')
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [subjectId, navigate])

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8f9fc] gap-3">
        <div className="w-12 h-12 border-4 border-orange-100 border-t-[#f97316] rounded-full animate-spin" />
        <p className="text-sm text-gray-400 font-bold">Loading subject details…</p>
      </div>
    )
  }

  if (!subject) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8f9fc] p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-400 flex items-center justify-center mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <p className="text-[#1a2744] font-black text-xl">{error || 'Subject not found'}</p>
        <button onClick={() => navigate('/admin')}
          className="mt-5 px-6 py-3 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-sm transition-all">
          Return to Dashboard
        </button>
      </div>
    )
  }

  const card = 'bg-white rounded-2xl shadow-sm border border-gray-200'

  const statBlocks = [
    { label: 'Total Exams',       value: exams.length,       sub: exams.length === 0 ? 'None yet' : 'Created',       icon: BookOpen,   bg: 'bg-[#1a2744]',   iconColor: 'text-blue-200' },
    { label: 'Total Assignments', value: assignments.length, sub: assignments.length === 0 ? 'None yet' : 'Created',  icon: BookMarked, bg: 'bg-[#f97316]',   iconColor: 'text-orange-200' },
    { label: 'Enrolled Students', value: students.length,    sub: students.length === 0 ? 'None yet' : 'Enrolled',   icon: Users,      bg: 'bg-[#1a2744]',   iconColor: 'text-blue-200' },
  ]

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
            <h1 className="text-xl font-black text-[#1a2744] tracking-tight">Subject Details</h1>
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

        {/* Subject Info */}
        <div className={`${card} p-6`}>
          <h2 className="text-base font-black text-[#1a2744] mb-4 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#f97316]" /> Subject Information
          </h2>
          <div className="space-y-3">
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Name</span>
              <span className="text-sm font-bold text-[#1a2744]">{subject.name}</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Tutor</span>
              <span className="text-sm font-bold text-[#1a2744]">{tutor?.full_name || tutor?.email || 'Not assigned'}</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Students Enrolled</span>
              <span className="text-sm font-bold text-[#1a2744]">{students.length}</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider w-32 pt-0.5">Class Link</span>
              <div className="flex-1 flex items-center gap-2">
                {subject.class_link ? (
                  <a
                    href={subject.class_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                  >
                    <LinkIcon className="w-4 h-4" /> Join Class
                  </a>
                ) : (
                  <span className="text-sm text-gray-400">Not set</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Stats Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className={`${card} p-4 flex items-center justify-between`}>
            <div className="flex items-center gap-3">
              <BookOpen className="w-5 h-5 text-[#f97316]" />
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase">Exams</p>
                <p className="text-xl font-black text-[#1a2744]">{exams.length}</p>
              </div>
            </div>
          </div>
          <div className={`${card} p-4 flex items-center justify-between`}>
            <div className="flex items-center gap-3">
              <BookMarked className="w-5 h-5 text-[#f97316]" />
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase">Assignments</p>
                <p className="text-xl font-black text-[#1a2744]">{assignments.length}</p>
              </div>
            </div>
          </div>
          <div className={`${card} p-4 flex items-center justify-between`}>
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-[#f97316]" />
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase">Students</p>
                <p className="text-xl font-black text-[#1a2744]">{students.length}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Notes */}
        <div className={card}>
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-black text-[#1a2744]">Notes</h2>
          </div>
          {notes.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No notes yet</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {notes.map(note => (
                <div key={note.id} className="px-6 py-4">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{note.title}</p>
                    <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{note.content}</p>
                    <p className="text-xs text-gray-400 mt-2">
                      {new Date(note.created_at).toLocaleDateString()} {note.updated_at !== note.created_at && '(updated)'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Exams */}
        <div className={card}>
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-black text-[#1a2744]">Exams</h2>
          </div>
          {exams.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No Exams Available</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {exams.map(exam => (
                <button key={exam.id} onClick={() => navigate(`/admin/exam/${exam.id}`)}
                  className="w-full px-6 py-4 hover:bg-orange-50 transition-colors flex items-center justify-between gap-4 text-left">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{exam.title || 'Untitled'}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {exam.is_published ? <span className="text-green-600 font-bold">Active</span> : <span className="text-gray-400">Closed</span>}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Assignments */}
        <div className={card}>
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-black text-[#1a2744]">Assignments</h2>
          </div>
          {assignments.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No Assignments Available</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {assignments.map(a => (
                <button key={a.id} onClick={() => navigate(`/admin/exam/${a.id}`)}
                  className="w-full px-6 py-4 hover:bg-orange-50 transition-colors flex items-center justify-between gap-4 text-left">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{a.title || 'Untitled'}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {a.is_published ? <span className="text-green-600 font-bold">Active</span> : <span className="text-gray-400">Closed</span>}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Enrolled Students */}
        <div className={card}>
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-black text-[#1a2744]">Enrolled Students</h2>
          </div>
          {students.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No students enrolled yet.</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {students.map(student => (
                <button key={student.id} onClick={() => navigate(`/admin/student/${student.id}`)}
                  className="w-full px-6 py-4 hover:bg-orange-50 transition-colors flex items-center justify-between gap-4 text-left">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{student.full_name}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}