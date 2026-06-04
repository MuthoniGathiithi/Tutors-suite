import React from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import HomePage from './pages/HomePage'
import TeacherDashboard from './pages/TeacherDashboard'
import TeacherLogin from './pages/TeacherLogin'
import ExamBuilder from './pages/ExamBuilder'
import ExamMonitor from './pages/ExamMonitor'
import ExamResults from './pages/ExamResults'
import JoinExam from './pages/JoinExam'
import StudentExam from './pages/StudentExam'
import ExamComplete from './pages/ExamComplete'
import './styles/globals.css'
import AuthCallback from './pages/AuthCallback'
import AssignmentBuilder from './pages/AssignmentBuilder'
import SubjectDetail from './pages/SubjectDetail'
import StudentResults from './pages/StudentResults'
import StudentAssignmentJoin from './pages/StudentAssignmentJoin'
import StudentAssignment from './pages/StudentAssignment'
import StudentPortal from './pages/StudentPortal'
import StudentPortalBooklet from './pages/StudentPortalBooklet'
import AdminDashboard from './pages/AdminDashboard'
import StudentPortalAccess from './pages/StudentPortalAccess'
import StudentReport from './pages/StudentReport'
import StudentDetails from './pages/StudentDetails'
import AdminSubjectDetails from './pages/AdminSubjectDetails'
import AdminExamDetails from './pages/AdminExamDetails'
import TutorDetails from './pages/TutorDetails'
import StudentSubjectDetails from './pages/StudentSubjectDetails'

export default function App() {
  return (
    <Router>
      <Routes>
        {/* Landing page */}
        <Route path="/" element={<HomePage />} />

        {/* Admin */}
        <Route path="/admin/subject/:subjectId" element={<AdminSubjectDetails />} />
        <Route path="/admin/exam/:examId" element={<AdminExamDetails />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/tutor/:tutorId" element={<TutorDetails />} />
        <Route path="/admin/student/:studentId" element={<StudentDetails />} />
        <Route path="/admin/student/:studentId/report" element={<StudentReport />} />

        {/* Student routes */}
        <Route path="/join" element={<JoinExam />} />
        <Route path="/exam/:attemptId" element={<StudentExam />} />
        <Route path="/exam-complete" element={<ExamComplete />} />
        <Route path="/results/:attemptId" element={<StudentResults />} />
        <Route path="/assignment" element={<StudentAssignmentJoin />} />
        <Route path="/student/portal-access" element={<StudentPortalAccess />} />
        <Route path="/assignment/take/:attemptId" element={<StudentAssignment />} />
        <Route path="/student/portal/:token" element={<StudentPortal />} />
        <Route path="/student/portal/:token/subject/:subjectId" element={<StudentSubjectDetails />} />
        <Route path="/student/portal/:token/booklet/:attemptId" element={<StudentPortalBooklet />} />
        <Route path="/student/report/:token" element={<StudentReport />} />

        {/* Teacher routes */}
        <Route path="/teacher/login" element={<TeacherLogin />} />
        <Route path="/teacher" element={<TeacherDashboard />} />
        <Route path="/teacher/subject/:subjectId" element={<SubjectDetail />} />
        <Route path="/teacher/student/:studentId" element={<StudentReport />} />
        <Route path="/teacher/exam/create" element={<ExamBuilder />} />
        <Route path="/teacher/exam/:examId/edit" element={<ExamBuilder />} />
        <Route path="/teacher/exam/:examId/monitor" element={<ExamMonitor />} />
        <Route path="/teacher/exam/:examId/results" element={<ExamResults />} />
        <Route path="/teacher/assignment/create" element={<AssignmentBuilder />} />
        <Route path="/teacher/assignment/:assignmentId/edit" element={<AssignmentBuilder />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
      </Routes>
    </Router>
  )
}
