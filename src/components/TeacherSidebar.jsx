import React from 'react'
import { LayoutDashboard, ClipboardList, Users, LogOut, Menu, X } from 'lucide-react'
import { authService } from '../services/supabase'
import { useNavigate } from 'react-router-dom'

export default function TeacherSidebar({ activeView, setActiveView, userName, userEmail }) {
  const navigate = useNavigate()
  const [isMobileOpen, setIsMobileOpen] = React.useState(false)

  const handleLogout = async () => {
    await authService.logout()
    navigate('/')
  }

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'assessments', label: 'Assessments', icon: ClipboardList },
    { id: 'students', label: 'Students', icon: Users },
  ]

  const handleNavClick = (id) => {
    if (setActiveView) {
      setActiveView(id)
    } else {
      navigate('/teacher')
    }
    setIsMobileOpen(false)
  }

  const SidebarContent = () => (
    <>
      {/* Header */}
      <div className="h-16 px-5 flex items-center gap-3 border-b" style={{ background: '#1a2744', borderColor: 'rgba(255,255,255,0.1)' }}>
        <img src="/rbl-logo.jpeg" alt="TutorsSuite" className="w-8 h-8 rounded-lg object-cover flex-shrink-0" />
        <div>
          <p className="font-bold text-white text-sm">TutorsSuite</p>
          <p className="text-xs text-white/60">Teacher</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-6 px-3 space-y-1">
        <p className="text-xs font-bold text-white/50 px-3 mb-4 uppercase tracking-wide">Menu</p>
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => handleNavClick(id)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-medium transition-all duration-200"
            style={{
              background: activeView === id ? '#f97316' : 'transparent',
              color: activeView === id ? 'white' : 'rgba(255,255,255,0.7)',
            }}
            onMouseEnter={(e) => {
              if (activeView !== id) {
                e.target.style.background = 'rgba(255,255,255,0.05)'
                e.target.style.color = 'white'
              }
            }}
            onMouseLeave={(e) => {
              if (activeView !== id) {
                e.target.style.background = 'transparent'
                e.target.style.color = 'rgba(255,255,255,0.7)'
              }
            }}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* User Profile */}
      <div className="px-3 py-4 border-t" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
        <div className="px-3 py-3 rounded-lg mb-3" style={{ background: 'rgba(255,255,255,0.05)' }}>
          <p className="text-sm font-bold text-white truncate">{userName || 'Teacher'}</p>
          <p className="text-xs text-white/60 mt-1 truncate">{userEmail}</p>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-base font-medium text-white/70 hover:text-white hover:bg-red-500/20 transition-all duration-200"
        >
          <LogOut className="w-4 h-4 flex-shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </>
  )

  return (
    <>
      {/* Mobile Toggle */}
      <div className="lg:hidden fixed top-4 left-4 z-50">
        <button
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
        >
          {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/20 z-30"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 flex flex-col transition-transform duration-300 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        style={{ background: '#1a2744' }}
      >
        <SidebarContent />
      </aside>

      {/* Desktop Spacer */}
      <div className="hidden lg:block w-60 flex-shrink-0" />
    </>
  )
}
