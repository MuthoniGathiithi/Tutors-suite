import React, { useRef, useState } from 'react'
import { ImagePlus, X, Loader2 } from 'lucide-react'
import { questionService, formatSupabaseError } from '../../services/supabase'

export default function QuestionImageUploader({ imageUrl, onImageChange, disabled = false }) {
  const fileRef = useRef(null)
  // FIX 2: containerRef lets us check whether the paste event originated
  // inside THIS uploader's own DOM subtree. Without this check, every
  // uploader on the page would race to handle the same paste event because
  // `onPaste` on a tabIndex div fires for any paste that bubbles up to it.
  const containerRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const uploadFile = async (file) => {
    if (!file || disabled) return
    setUploading(true)
    setError('')
    try {
      const url = await questionService.uploadQuestionImage(file)
      onImageChange(url)
    } catch (err) {
      setError(formatSupabaseError(err, 'Image upload failed'))
    } finally {
      setUploading(false)
    }
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (file) uploadFile(file)
    e.target.value = ''
  }

  const handlePaste = (e) => {
    if (disabled || uploading) return

    // FIX 2: Only handle the paste if the currently-focused element is inside
    // this specific uploader container. RichTextEditor calls e.stopPropagation()
    // on its own paste handler, so pastes inside the editor never reach here.
    // This guard is a second line of defence: if for any reason stopPropagation
    // didn't fire (e.g. a plain <textarea> in the same card), we still won't
    // steal that paste event.
    if (containerRef.current && !containerRef.current.contains(document.activeElement)) {
      return
    }

    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type?.startsWith('image/')) {
        e.preventDefault()
        const file = item.getAsFile()
        if (file) uploadFile(file)
        return
      }
    }
  }

  if (imageUrl) {
    return (
      <div
        ref={containerRef}
        className="relative inline-block max-w-full"
        onPaste={handlePaste}
        tabIndex={0}
      >
        <img
          src={imageUrl}
          alt="Question attachment"
          className="rounded-xl max-h-[180px] border border-gray-200 object-contain"
          onError={(e) => {
            console.error('Image failed to load:', imageUrl)
            e.target.style.display = 'none'
          }}
          onLoad={(e) => {
            e.target.style.display = 'block'
          }}
        />
        {!disabled && (
          <button
            type="button"
            onClick={() => onImageChange(null)}
            className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-red-500 text-white flex items-center justify-center shadow-md hover:bg-red-600 z-10"
            aria-label="Remove image"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    )
  }

  return (
    <div ref={containerRef} onPaste={handlePaste} tabIndex={0} className="outline-none">
      <div
        className={`border-2 border-dashed rounded-xl p-4 text-center transition-colors ${
          disabled ? 'border-gray-100 bg-gray-50 opacity-60' : 'border-gray-200 hover:border-purple-300 bg-gray-50/50'
        }`}
      >
        {uploading ? (
          <div className="flex flex-col items-center gap-2 py-2">
            <Loader2 className="w-6 h-6 text-purple-600 animate-spin" />
            <span className="text-xs font-semibold text-gray-500">Uploading…</span>
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={disabled}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border-2 border-gray-200 text-sm font-bold text-gray-700 hover:border-purple-400 hover:text-purple-700 disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" />
              Attach image
            </button>
            <p className="text-xs text-gray-400 mt-2 font-medium">or paste screenshot</p>
          </>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
        disabled={disabled}
      />
      {error && (
        <p className="text-xs text-red-600 font-semibold mt-1.5">{error}</p>
      )}
    </div>
  )
}