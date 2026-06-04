
import React, { useRef, useState, useEffect } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { questionService, formatSupabaseError } from '../../services/supabase'

export default function RichTextEditor({ value, onChange, placeholder = 'Enter text...', disabled = false }) {
  const editorRef = useRef(null)
  const fileRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [draggedWrapper, setDraggedWrapper] = useState(null)
  const [isFocused, setIsFocused] = useState(false)
  const [internalValue, setInternalValue] = useState('')

  useEffect(() => {
    if (value !== internalValue && !isFocused) {
      setInternalValue(value)
      if (editorRef.current) {
        editorRef.current.innerHTML = renderMarkdown(value)
      }
    }
  }, [value, internalValue, isFocused])

  // Convert markdown (text + image markdown) → HTML for the contenteditable div
  const renderMarkdown = (text) => {
    if (!text) return ''
    return text
      .replace(
        /!\[([^\]]*)\]\(([^)]+)\)/g,
        '<div class="inline-image-wrapper" contenteditable="false">' +
          '<img src="$2" alt="$1" class="inline-image" draggable="true" data-image-url="$2" />' +
          '<button type="button" class="remove-image-btn" data-remove-image="true">×</button>' +
        '</div>'
      )
      .replace(/\n/g, '<br>')
  }

  // Convert the editor HTML back to markdown text + image markdown
  const htmlToMarkdown = (html) => {
    if (!html) return ''

    // Pull out each image wrapper and replace with a placeholder
    const imgRegex =
      /<div[^>]*class="[^"]*inline-image-wrapper[^"]*"[^>]*>[\s\S]*?data-image-url="([^"]*)"[\s\S]*?<\/div>/g
    const images = []
    let m
    while ((m = imgRegex.exec(html)) !== null) {
      images.push({ url: m[1], fullTag: m[0] })
    }

    let result = html
    images.forEach((img, i) => {
      result = result.replace(img.fullTag, `__IMG_${i}__`)
    })

    result = result.replace(/<br\s*\/?>/gi, '\n')
    result = result.replace(/<[^>]*>/g, '')

    images.forEach((img, i) => {
      result = result.replace(`__IMG_${i}__`, `\n![Image](${img.url})\n`)
    })

    return result
  }

  const handleContentChange = () => {
    if (editorRef.current) {
      const markdown = htmlToMarkdown(editorRef.current.innerHTML)
      setInternalValue(markdown)
      onChange(markdown)
    }
  }

  const handleFocus = () => setIsFocused(true)
  const handleBlur = () => {
    setIsFocused(false)
    handleContentChange()
  }

  const uploadFile = async (file) => {
    if (!file || disabled) return
    setUploading(true)
    setUploadError('')
    try {
      const url = await questionService.uploadQuestionImage(file)
      insertImageAtCursor(url)
    } catch (err) {
      setUploadError(formatSupabaseError(err, 'Image upload failed'))
    } finally {
      setUploading(false)
    }
  }

  // Insert an image wrapper at the current cursor position inside the editor
  const insertImageAtCursor = (imageUrl) => {
    if (!editorRef.current) return

    const wrapper = document.createElement('div')
    wrapper.className = 'inline-image-wrapper'
    wrapper.setAttribute('contenteditable', 'false')

    const img = document.createElement('img')
    img.src = imageUrl
    img.alt = 'Image'
    img.className = 'inline-image'
    img.draggable = true
    img.setAttribute('data-image-url', imageUrl)

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'remove-image-btn'
    btn.setAttribute('data-remove-image', 'true')
    btn.textContent = '×'

    wrapper.appendChild(img)
    wrapper.appendChild(btn)

    // Focus the editor first so getSelection works
    editorRef.current.focus()
    const selection = window.getSelection()
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0)
      range.deleteContents()
      range.insertNode(wrapper)
      // Move cursor to after the inserted wrapper
      range.setStartAfter(wrapper)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
    } else {
      editorRef.current.appendChild(wrapper)
    }

    handleContentChange()
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (file) uploadFile(file)
    e.target.value = ''
  }

  const handlePaste = (e) => {
    if (disabled || uploading) return
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type?.startsWith('image/')) {
        // Stop the paste from also bubbling to QuestionImageUploader above
        e.preventDefault()
        e.stopPropagation()
        const file = item.getAsFile()
        if (file) uploadFile(file)
        return
      }
    }
    // For non-image pastes, still stop propagation so the uploader never sees it
    e.stopPropagation()
  }

  // ── Drag-to-reposition ────────────────────────────────────────────────────
  const handleDragStart = (e) => {
    const wrapper = e.target.closest('.inline-image-wrapper')
    if (!wrapper) return
    setDraggedWrapper(wrapper)
    // defer opacity change so the drag ghost still renders at full opacity
    requestAnimationFrame(() => { wrapper.style.opacity = '0.35' })
    e.dataTransfer.effectAllowed = 'move'
    // setData is required in Firefox for drag to work
    e.dataTransfer.setData('text/plain', '')
  }

  const handleDragEnd = () => {
    if (draggedWrapper) {
      draggedWrapper.style.opacity = '1'
      setDraggedWrapper(null)
    }
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }

  const handleDrop = (e) => {
    e.preventDefault()

    // External image file dragged onto the editor
    const files = e.dataTransfer?.files
    if (files && files.length > 0 && files[0].type.startsWith('image/')) {
      uploadFile(files[0])
      return
    }

    // Internal drag-to-reposition
    if (draggedWrapper && editorRef.current) {
      // Robust caret/range-from-point helper that works across browsers
      const getRangeAtPoint = (x, y) => {
        if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y)
        if (document.caretPositionFromPoint) {
          const pos = document.caretPositionFromPoint(x, y)
          if (!pos) return null
          const range = document.createRange()
          range.setStart(pos.offsetNode, pos.offset)
          range.collapse(true)
          return range
        }
        return null
      }

      const range = getRangeAtPoint(e.clientX, e.clientY)

      // If dropping directly onto another image wrapper, insert before/after
      const elAtPoint = document.elementFromPoint(e.clientX, e.clientY)
      const wrapperAtPoint = elAtPoint ? elAtPoint.closest('.inline-image-wrapper') : null

      try {
        if (wrapperAtPoint && wrapperAtPoint !== draggedWrapper) {
          // Decide whether to insert before or after based on horizontal midpoint
          const rect = wrapperAtPoint.getBoundingClientRect()
          const insertBefore = (e.clientX - rect.left) < rect.width / 2
          if (insertBefore) wrapperAtPoint.parentNode.insertBefore(draggedWrapper, wrapperAtPoint)
          else wrapperAtPoint.parentNode.insertBefore(draggedWrapper, wrapperAtPoint.nextSibling)
          draggedWrapper.style.opacity = '1'
        } else if (range && !draggedWrapper.contains(range.startContainer)) {
          // Move the whole wrapper node (not a clone) to the new caret position
          range.insertNode(draggedWrapper)
          draggedWrapper.style.opacity = '1'
          // Place cursor just after the repositioned image
          range.setStartAfter(draggedWrapper)
          range.collapse(true)
          const sel = window.getSelection()
          sel.removeAllRanges()
          sel.addRange(range)
        } else {
          // Fallback: append at end
          editorRef.current.appendChild(draggedWrapper)
          draggedWrapper.style.opacity = '1'
        }
      } catch (err) {
        // If anything goes wrong, fallback to appending
        editorRef.current.appendChild(draggedWrapper)
        draggedWrapper.style.opacity = '1'
      }

      setDraggedWrapper(null)
      handleContentChange()
    }
  }

  const handleClick = (e) => {
    if (e.target.getAttribute('data-remove-image') === 'true') {
      e.preventDefault()
      e.stopPropagation()
      const wrapper = e.target.closest('.inline-image-wrapper')
      if (wrapper) {
        wrapper.remove()
        handleContentChange()
      }
    }
  }

  return (
    <div className="space-y-2">
      <style>{`
        .inline-image-wrapper {
          display: inline-block;
          position: relative;
          margin: 4px 6px;
          vertical-align: middle;
          cursor: default;
          user-select: none;
        }
        .inline-image {
          max-height: 180px;
          max-width: 100%;
          border-radius: 8px;
          border: 1px solid #e5e7eb;
          object-fit: contain;
          cursor: grab;
          display: block;
        }
        .inline-image:active {
          cursor: grabbing;
        }
        .remove-image-btn {
          position: absolute;
          top: -8px;
          right: -8px;
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: #ef4444;
          color: white;
          font-size: 14px;
          line-height: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 1px 4px rgba(0,0,0,0.2);
          border: none;
          padding: 0;
          z-index: 10;
        }
        .remove-image-btn:hover {
          background: #dc2626;
        }
      `}</style>

      <div
        ref={editorRef}
        contentEditable={!disabled}
        onInput={handleContentChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onPaste={handlePaste}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={handleClick}
        data-placeholder={placeholder}
        className={`w-full px-4 py-3 rounded-xl border-2 border-gray-200 bg-white min-h-[120px] focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-200 transition-all text-sm sm:text-base font-medium empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400 empty:before:pointer-events-none ${
          disabled ? 'opacity-60 bg-gray-50' : ''
        }`}
        style={{ whiteSpace: 'pre-wrap', lineHeight: '1.7' }}
        suppressContentEditableWarning
      />

      {!disabled && (
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              // Re-focus editor so cursor position is preserved before file dialog opens
              editorRef.current?.focus()
              // Small delay ensures focus registers before input steals it
              setTimeout(() => fileRef.current?.click(), 50)
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-sm font-bold text-gray-700 hover:border-purple-400 hover:text-purple-700 disabled:opacity-50 transition-all"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <ImagePlus className="w-4 h-4" />
                Insert image
              </>
            )}
          </button>
          <p className="text-xs text-gray-400 font-medium">
            Insert multiple images • paste or drag to reposition
          </p>
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          // Support selecting multiple files at once
          const files = Array.from(e.target.files || [])
          files.forEach(f => uploadFile(f))
          e.target.value = ''
        }}
        disabled={uploading || disabled}
      />

      {uploadError && (
        <p className="text-xs text-red-600 font-semibold">{uploadError}</p>
      )}
    </div>
  )
}
