import React, { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Shield, Eye, Lock, Zap, ArrowRight } from 'lucide-react'

export default function HomePage() {
  const navigate = useNavigate()
  const sectionRef = useRef(null)

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) el.classList.add('hiw-visible') },
      { threshold: 0.15 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  return (
    <div className="page-shell min-h-screen bg-white text-black overflow-x-hidden selection:bg-orange-100">
      <style>{`
        @keyframes dashFlow   { to { stroke-dashoffset: -40; } }
        @keyframes dotTravel  { 0%{offset-distance:0%;opacity:0} 8%{opacity:1} 92%{opacity:1} 100%{offset-distance:100%;opacity:0} }
        @keyframes popIn      { 0%{transform:scale(.7);opacity:0} 70%{transform:scale(1.08)} 100%{transform:scale(1);opacity:1} }
        @keyframes fadeUp     { from{opacity:0;transform:translateY(22px)} to{opacity:1;transform:translateY(0)} }
        @keyframes numPulse   { 0%,100%{transform:scale(1)} 50%{transform:scale(1.07)} }
        @keyframes dottedSpin { to { stroke-dashoffset: -60; } }

        .hiw-step { opacity:0; transform:translateY(22px); }
        .hiw-arrow { opacity:0; }
        .hiw-visible .hiw-step { animation: fadeUp .55s cubic-bezier(.22,1,.36,1) both; }
        .hiw-visible .hiw-arrow { animation: fadeUp .4s ease both; }
        .hiw-visible .hiw-step:nth-child(1) { animation-delay:.15s; }
        .hiw-visible .hiw-step:nth-child(3) { animation-delay:.45s; }
        .hiw-visible .hiw-step:nth-child(5) { animation-delay:.75s; }
        .hiw-visible .hiw-arrow:nth-child(2) { animation-delay:.35s; }
        .hiw-visible .hiw-arrow:nth-child(4) { animation-delay:.65s; }

        .hiw-numring  { animation: none; }
        .hiw-visible .hiw-numring  { animation: popIn .5s cubic-bezier(.34,1.56,.64,1) both; }
        .hiw-visible .hiw-step:nth-child(1) .hiw-numring { animation-delay:.25s; }
        .hiw-visible .hiw-step:nth-child(3) .hiw-numring { animation-delay:.55s; }
        .hiw-visible .hiw-step:nth-child(5) .hiw-numring { animation-delay:.85s; }

        .hiw-numwrap:hover .hiw-numinner { animation: numPulse .9s ease-in-out infinite; }
        .hiw-icon { transition: background .25s, color .25s, transform .25s; }
        .hiw-step:hover .hiw-icon { background: #e87720 !important; color: #fff !important; transform: scale(1.12); }
        .hiw-step:hover .hiw-label { color: #e87720; }
        .hiw-label { transition: color .2s; }

        .arrow-dash {
          fill: none;
          stroke: #fbd1a2;
          stroke-width: 2.5;
          stroke-dasharray: 8 5;
          stroke-linecap: round;
          animation: dashFlow 1.1s linear infinite;
        }
        .arrow-dot {
          fill: #e87720;
          offset-path: path('M10,32 Q60,-8 112,32');
          animation: dotTravel 1.7s ease-in-out infinite;
        }
        .arrow-dot2 { animation-delay: .55s; }
      `}</style>

      {/* Background dashed circles */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <svg className="absolute w-full h-full" viewBox="0 0 1400 900" preserveAspectRatio="xMidYMid slice">
          <defs><style>{`
            .dc{fill:none;stroke-width:2}
            .dc1{stroke:rgba(232,119,32,.10)} .dc2{stroke:rgba(232,119,32,.08)}
            .dc3{stroke:rgba(232,119,32,.06)} .dc4{stroke:rgba(13,34,86,.09)}
          `}</style></defs>
          <circle cx="1100" cy="300" r="200" className="dc dc1" strokeDasharray="15,10"/>
          <circle cx="300"  cy="500" r="180" className="dc dc2" strokeDasharray="20,15"/>
          <circle cx="1150" cy="750" r="150" className="dc dc3" strokeDasharray="12,8"/>
          <circle cx="700"  cy="150" r="120" className="dc dc4" strokeDasharray="18,12"/>
        </svg>
      </div>

      {/* Nav */}
      <nav className="fixed top-0 w-full bg-white/90 backdrop-blur-md border-b border-orange-100 z-50">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-4 flex justify-between items-center gap-2">
          {/* Logo */}
          <div className="flex items-center gap-2 shrink-0">
            <img src="/rbl-logo.jpeg" alt="Reliable Tuition Centre" className="h-16 w-16 rounded-full object-cover" />
            <h1 className="text-lg sm:text-xl font-bold text-[#0d2256] tracking-tight">TutorsSuite</h1>
          </div>
          
        </div>
      </nav>

      {/* Hero */}
      <div className="relative pt-28 sm:pt-36 pb-16 sm:pb-28 min-h-0 md:min-h-[920px] flex items-center z-10">
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-100 rounded-full blur-3xl -z-10 opacity-70"/>
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-blue-50 rounded-full blur-3xl -z-10 opacity-70"/>
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 grid md:grid-cols-2 gap-8 md:gap-12 items-center">
          <div className="text-left relative z-20 max-w-xl w-full">
            <h2 className="text-3xl sm:text-5xl md:text-6xl font-bold mb-4 sm:mb-6 leading-tight text-[#0d2256] tracking-tight">
              Smart Learning & <br/><span className="text-[#e87720]">Assessment Management System</span>
            </h2>
            <p className="text-base sm:text-xl text-gray-500 mb-8 sm:mb-10 leading-relaxed">
             Manage learning, assignments, and secure online examinations in one powerful platform.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => navigate('/student/portal-access')}
                className="px-6 sm:px-8 py-3 sm:py-3.5 rounded-full bg-orange-50 border border-orange-200 hover:bg-orange-100 active:scale-95 transition-all font-semibold text-sm sm:text-base text-[#0d2256] w-full sm:w-fit flex items-center justify-center gap-2"
              >
                Student Portal
              </button>
              <button
                onClick={() => navigate('/teacher')}
                className="px-6 sm:px-8 py-3 sm:py-3.5 rounded-full bg-[#e87720] hover:bg-[#cf6a18] active:scale-95 transition-all font-semibold text-sm sm:text-base text-white shadow-md w-full sm:w-fit flex items-center justify-center gap-2 group"
              >
                Tutor Dashboard
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </button>
              <button
                onClick={() => navigate('/admin')}
                className="px-6 sm:px-8 py-3 sm:py-3.5 rounded-full bg-white/90 border border-[#0d2256]/20 hover:bg-slate-50 active:scale-95 transition-all font-semibold text-sm sm:text-base text-[#0d2256] w-full sm:w-fit flex items-center justify-center gap-2"
              >
                Admin Dashboa
              </button>
            </div>
          </div>
          <div className="absolute right-0 top-0 bottom-0 w-1/2 hidden md:block select-none pointer-events-none">
            <div className="absolute inset-0 bg-orange-400/10 rounded-full blur-3xl scale-95 translate-x-12"/>
            <div className="w-full h-full relative overflow-hidden">
              <img src="/hero-student.jpg" alt="Student taking an exam" className="w-full h-full object-cover object-center"
                style={{ clipPath: 'path("M 120 0 C 400 180, -150 550, 250 1000 L 1400 1000 L 1400 0 Z")', width:'100%', height:'100%' }}/>
            </div>
          </div>
          <div className="block md:hidden relative w-full h-[420px] overflow-hidden rounded-2xl mt-6">
            <img src="/hero-student.jpg" alt="Student taking an exam" className="w-full h-full object-cover"/>
          </div>
        </div>
      </div>

      

      {/* Footer */}
      <div className="py-8 px-6 border-t border-orange-100 text-gray-400 text-sm relative z-10 bg-white">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <img src="/rbl-logo.jpeg" alt="Reliable Tuition Centre" className="h-14 w-14 rounded-full object-cover opacity-80" />
            <p className="font-medium text-gray-500">TutorsSuite —  Smart Learning & Assessment Management System</p>
          </div>
          <p>© 2026 All rights reserved</p>
        </div>
      </div>
    </div>
  )
}