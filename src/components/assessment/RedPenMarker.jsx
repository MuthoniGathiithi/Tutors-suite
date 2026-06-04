import React, { useRef, useEffect, useState, useCallback } from 'react'
import { Pen, Eraser, Trash2 } from 'lucide-react'

/**
 * RedPenMarker — overlays a transparent canvas on top of its children so a
 * tutor can annotate any student answer with a red pen.
 *
 * Props:
 *   onSave(dataUrl|null)  – called whenever a stroke ends or the canvas is cleared
 *   existingDrawing       – base64 PNG from DB; loaded on mount / prop change
 *   disabled              – disables all interaction
 *
 *   FIX 2 — single-pen-per-booklet API:
 *   forceActive    (bool)   – parent controls whether the pen is open
 *   onActivate     (fn)     – called when the user clicks "Red pen" to open
 *   onDeactivate   (fn)     – called when the user clicks "Close pen"
 *
 * When forceActive/onActivate/onDeactivate are NOT supplied the component falls
 * back to its original self-contained toggle behaviour, preserving backward
 * compatibility with any other call-sites.
 */
export default function RedPenMarker({
  onSave,
  existingDrawing,
  disabled,
  children,
  // Single-pen coordination props (optional)
  forceActive,
  onActivate,
  onDeactivate
}) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [mode, setMode] = useState('pen') // 'pen' | 'eraser'

  // When parent provides forceActive the component is controlled; otherwise use
  // its own local state (original behaviour).
  const isControlled = forceActive !== undefined
  const [localActive, setLocalActive] = useState(false)
  const isActive = isControlled ? forceActive : localActive

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const rect = container.getBoundingClientRect()

    // Always use the container's displayed dimensions for consistency
    // This ensures drawing coordinates match between tutor and student views
    canvas.width = Math.max(1, Math.round(rect.width))
    canvas.height = Math.max(1, Math.round(rect.height))

    const ctx = canvas.getContext('2d')
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#dc2626'
    ctx.lineWidth = 2

    if (existingDrawing) {
      // Load and draw the existing image scaled to current container dimensions
      const img = new Image()
      img.onload = () => {
        // Draw the saved image scaled to fit the current container
        // This ensures annotations appear at the correct size and position
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      }
      img.src = existingDrawing
    }
  }, [existingDrawing])

  useEffect(() => {
    if (isActive) setupCanvas()
  }, [isActive, setupCanvas])

  useEffect(() => {
    const handleResize = () => { if (isActive) setupCanvas() }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [isActive, setupCanvas])

  const startDrawing = (e) => {
    if (disabled || !isActive) return
    setIsDrawing(true)
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    const x = (e.clientX ?? e.touches?.[0]?.clientX) - rect.left
    const y = (e.clientY ?? e.touches?.[0]?.clientY) - rect.top
    const ctx = canvas.getContext('2d')
    ctx.beginPath()
    ctx.moveTo(x, y)
  }

  const draw = (e) => {
    if (!isDrawing || disabled || !isActive) return
    e.preventDefault()
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    const x = (e.clientX ?? e.touches?.[0]?.clientX) - rect.left
    const y = (e.clientY ?? e.touches?.[0]?.clientY) - rect.top
    const ctx = canvas.getContext('2d')
    if (mode === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.lineWidth = 20
    } else {
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = '#dc2626'
      ctx.lineWidth = 2
    }
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const stopDrawing = () => {
    if (isDrawing) {
      setIsDrawing(false)
      const canvas = canvasRef.current
      const ctx = canvas.getContext('2d')
      ctx.closePath()
      onSave(canvas.toDataURL('image/png'))
    }
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    onSave(null)
  }

  const handleToggle = () => {
    if (isActive) {
      // Closing
      if (isControlled) { onDeactivate?.() }
      else { setLocalActive(false) }
    } else {
      // Opening
      if (isControlled) { onActivate?.() }
      else { setLocalActive(true) }
    }
  }

  return (
    <div className="relative">
      {/* Only show toggle button if not controlled by parent (global pen mode) */}
      {!isControlled && (
        <div className="flex items-center gap-2 mb-2">
          <button
            onClick={handleToggle}
            disabled={disabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 text-xs font-bold transition-all ${
              isActive
                ? 'bg-red-50 border-red-400 text-red-700'
                : 'border-gray-200 text-gray-600 hover:border-red-300 hover:text-red-600'
            } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <Pen className="w-3.5 h-3.5" />
            {isActive ? 'Close pen' : 'Red pen'}
          </button>

          {isActive && (
            <>
              <button
                onClick={() => setMode('pen')}
                disabled={disabled}
                className={`p-1.5 rounded-lg border transition-all ${
                  mode === 'pen'
                    ? 'bg-red-100 border-red-400 text-red-700'
                    : 'border-gray-200 text-gray-400 hover:border-red-300 hover:text-red-600'
                }`}
                title="Pen"
              >
                <Pen className="w-4 h-4" />
              </button>
              <button
                onClick={() => setMode('eraser')}
                disabled={disabled}
                className={`p-1.5 rounded-lg border transition-all ${
                  mode === 'eraser'
                    ? 'bg-gray-200 border-gray-400 text-gray-700'
                    : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-600'
                }`}
                title="Eraser"
              >
                <Eraser className="w-4 h-4" />
              </button>
              <button
                onClick={clearCanvas}
                disabled={disabled}
                className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:border-red-300 hover:text-red-600 transition-all"
                title="Clear all"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      )}

      {/* When controlled by parent, show pen/eraser/clear tools if active */}
      {isControlled && isActive && (
        <div className="flex items-center gap-2 mb-2">
          <button
            onClick={() => setMode('pen')}
            disabled={disabled}
            className={`p-1.5 rounded-lg border transition-all ${
              mode === 'pen'
                ? 'bg-red-100 border-red-400 text-red-700'
                : 'border-gray-200 text-gray-400 hover:border-red-300 hover:text-red-600'
            }`}
            title="Pen"
          >
            <Pen className="w-4 h-4" />
          </button>
          <button
            onClick={() => setMode('eraser')}
            disabled={disabled}
            className={`p-1.5 rounded-lg border transition-all ${
              mode === 'eraser'
                ? 'bg-gray-200 border-gray-400 text-gray-700'
                : 'border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-600'
            }`}
            title="Eraser"
          >
            <Eraser className="w-4 h-4" />
          </button>
          <button
            onClick={clearCanvas}
            disabled={disabled}
            className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:border-red-300 hover:text-red-600 transition-all"
            title="Clear all"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      <div ref={containerRef} className="relative min-w-0 overflow-hidden">
        {children}
        {isActive && (
          <canvas
            ref={canvasRef}
            onMouseDown={startDrawing}
            onMouseMove={draw}
            onMouseUp={stopDrawing}
            onMouseLeave={stopDrawing}
            onTouchStart={startDrawing}
            onTouchMove={draw}
            onTouchEnd={stopDrawing}
            className="absolute inset-0 cursor-crosshair pointer-events-auto"
            style={{ touchAction: 'none', zIndex: 10 }}
          />
        )}
      </div>
    </div>
  )
}
