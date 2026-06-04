import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, Users, FileText, GraduationCap, AlertCircle, ChevronRight } from 'lucide-react'
import { adminService } from '../services/supabase'

export default function TutorDetails() {
  const navigate = useNavigate()
  const { tutorId } = useParams()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tutor, setTutor] = useState(null)
  const [tutorDetails, setTutorDetails] = useState({ subjects: [], exams: [], students: [] })

  useEffect(() => {
    const loadTutorDetails = async () => {
      try {
        setLoading(true)
        const data = await adminService.getOverview()
        const foundTutor = data.teachers.find(t => t.user_id === tutorId)
        if (!foundTutor) {
          setError('Tutor not found')
          return
        }
        setTutor(foundTutor)

        const tutorSubjects = data.subjects.filter(s => s.teacher_id === tutorId)
        const tutorExams = data.exams.filter(e => e.teacher_id === tutorId)
        const tutorStudentIds = (data.studentAssignments || []).filter(link => link.teacher_id === tutorId).map(link => link.student_id)
        const tutorStudents = data.students.filter(s => tutorStudentIds.includes(s.id))
        
        setTutorDetails({ subjects: tutorSubjects, exams: tutorExams, students: tutorStudents })
      } catch (err) {
        setError(err.message || 'Could not load tutor details.')
      } finally {
        setLoading(false)
      }
    }

    loadTutorDetails()
  }, [tutorId])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-orange-100 border-t-[#f97316] rounded-full animate-spin mx-auto mb-4" />
          <p className="text-base font-bold text-gray-400">Loading tutor details…</p>
        </div>
      </div>
    )
  }

  if (error || !tutor) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] flex items-center justify-center p-6">
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm max-w-md w-full p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-400 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8" />
          </div>
          <p className="text-[#1a2744] font-black text-xl mb-4">{error || 'Tutor not found'}</p>
          <button onClick={() => navigate('/admin')} className="px-6 py-3 rounded-xl bg-[#f97316] hover:bg-[#ea6c0a] text-white font-bold text-sm transition-all">
            Return to Dashboard
          </button>
        </div>
      </div>
    )
  }

  const { subjects, exams, students } = tutorDetails
  const assignments = exams.filter(e => e.assessment_type === 'assignment')
  const examsOnly = exams.filter(e => e.assessment_type !== 'assignment')

  return (
    <div className="min-h-screen bg-[#f8f9fc] antialiased text-slate-800 pb-20">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-6xl mx-auto px-6 h-20 flex items-center gap-4">
          <button onClick={() => navigate('/admin')} className="p-2.5 rounded-xl border border-gray-200 hover:border-orange-300 bg-white hover:bg-orange-50 text-gray-500 hover:text-orange-600 transition-all">
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
          </button>
          <div className="flex-1">
            <h1 className="text-xl font-black text-[#1a2744] tracking-tight">Tutor Details</h1>
            <p className="text-xs text-gray-400 font-medium mt-0.5">{tutor.full_name || tutor.email}</p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-8 space-y-6">
        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-100 flex gap-3 text-red-800 text-sm font-bold items-center">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#1a2744] p-5 rounded-2xl text-white">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-wider opacity-70">Subjects</p>
                <p className="text-3xl font-black mt-2">{subjects.length}</p>
                <p className="text-[11px] font-medium mt-1 text-blue-200">Managed</p>
              </div>
              <BookOpen className="w-12 h-12 opacity-20" />
            </div>
          </div>
          <div className="bg-[#f97316] p-5 rounded-2xl text-white">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-wider opacity-70">Exams</p>
                <p className="text-3xl font-black mt-2">{examsOnly.length}</p>
                <p className="text-[11px] font-medium mt-1 text-orange-200">Created</p>
              </div>
              <FileText className="w-12 h-12 opacity-20" />
            </div>
          </div>
          <div className="bg-[#1a2744] p-5 rounded-2xl text-white">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-wider opacity-70">Assignments</p>
                <p className="text-3xl font-black mt-2">{assignments.length}</p>
                <p className="text-[11px] font-medium mt-1 text-blue-200">Created</p>
              </div>
              <GraduationCap className="w-12 h-12 opacity-20" />
            </div>
          </div>
          <div className="bg-[#1a2744] p-5 rounded-2xl text-white">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-wider opacity-70">Students</p>
                <p className="text-3xl font-black mt-2">{students.length}</p>
                <p className="text-[11px] font-medium mt-1 text-blue-200">Assigned</p>
              </div>
              <Users className="w-12 h-12 opacity-20" />
            </div>
          </div>
        </div>

        {/* Subjects Container */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-black text-[#1a2744] flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#f97316]" /> Subjects
            </h2>
          </div>
          {subjects.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No subjects managed yet.</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {subjects.map((subject, index) => (
                <button key={subject.id} onClick={() => navigate(`/admin/subject/${subject.id}`)} className="w-full px-6 py-4 hover:bg-orange-50 transition-colors flex items-center justify-between gap-4 text-left">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{index + 1}. {subject.name}</p>
                    <p className="text-xs text-gray-400 mt-1">Tutor: {tutor.full_name || tutor.email || 'Not assigned'}</p>
                    {subject.description && <p className="text-xs text-gray-400 mt-1">{subject.description}</p>}
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Students */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-black text-[#1a2744] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#f97316]" /> Students
            </h2>
          </div>
          {students.length === 0 ? (
            <div className="p-8 text-center"><p className="text-sm text-gray-400">No students assigned yet.</p></div>
          ) : (
            <div className="divide-y divide-gray-100">
              {students.map((student, index) => (
                <button key={student.id} onClick={() => navigate(`/admin/student/${student.id}`)} className="w-full px-6 py-4 hover:bg-orange-50 transition-colors flex items-center justify-between gap-4 text-left">
                  <div className="flex-1">
                    <p className="font-bold text-[#1a2744]">{index + 1}. {student.full_name}</p>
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
