import React, { useState, useRef } from 'react'
import { normalizeQuestionType, QUESTION_TYPES } from '../../lib/questionTypes'
import MCQBlock from './MCQBlock'
import TextAnswerBlock from './TextAnswerBlock'
import EssayBlock from './EssayBlock'
import { questionService } from '../../services/supabase'
import { ImagePlus, X, Loader2 } from 'lucide-react'
import ImageModal from '../ImageModal'

export default function QuestionRenderer({ question, value, onChange, readOnly = false, allowImageUpload = true }) {
  const type = normalizeQuestionType(question.question_type)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [imageError, setImageError] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [modalImage, setModalImage] = useState(null)
  const fileRef = useRef(null)
  const valueRef = useRef(value)
  valueRef.current = value

  const parseAnswerImages = (text) => {
    if (!text) return { plainText: '', images: [] }
    const images = []
    const mdRegex = /!\[([^\]]*)\]\(([^)]+)\)/g
    let match
    while ((match = mdRegex.exec(text)) !== null) {
      images.push({ alt: match[1] || 'Image', src: match[2] })
    }
    let plainText = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '')
    const bareUrlRegex = /(https?:\/\/[^\s]+\.(?:jpg|jpeg|png|gif|webp|svg)[^\s]*)/gi
    while ((match = bareUrlRegex.exec(plainText)) !== null) {
      images.push({ alt: 'Image', src: match[1] })
    }
    // NOTE: Do NOT call .trim() here. Trimming strips leading/trailing spaces
    // from the student's answer on every re-render of the controlled textarea,
    // which causes the Space key to appear non-functional mid-sentence.
    plainText = plainText.replace(bareUrlRegex, '')
    const b64Regex = /(data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+)/g
    while ((match = b64Regex.exec(plainText)) !== null) {
      images.push({ alt: 'Image', src: match[1] })
    }
    plainText = plainText.replace(b64Regex, '')
    // Deduplicate collected images by src while preserving order
    const seen = new Set()
    const uniq = []
    for (const im of images) {
      if (!seen.has(im.src)) {
        seen.add(im.src)
        uniq.push(im)
      }
    }
    return { plainText, images: uniq }
  }

  const rebuildValue = (newPlainText, images) => {
    if (!images.length) return newPlainText
    return newPlainText + images.map(i => `\n![${i.alt}](${i.src})`).join('')
  }

  const handleImageUpload = async (file) => {
    if (!file || readOnly) return
    setUploading(true)
    setUploadError('')
    try {
      const imageUrl = await questionService.uploadQuestionImage(file)
      const { plainText, images } = parseAnswerImages(valueRef.current)
      onChange(rebuildValue(plainText, [...images, { alt: 'Image', src: imageUrl }]), false)
    } catch (err) {
      setUploadError('Failed to upload image. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (file) handleImageUpload(file)
    e.target.value = ''
  }

  const handlePaste = (e) => {
    if (readOnly) return
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) { e.preventDefault(); handleImageUpload(file) }
      }
    }
  }

  const questionImage = question.image_url && !imageError ? (
    <img
      src={question.image_url}
      alt="Question image"
      className="rounded-xl max-w-full mb-4 border border-gray-200 object-contain max-h-64 cursor-pointer hover:opacity-90 transition-opacity"
      onError={() => setImageError(true)}
      onClick={() => setModalImage({ src: question.image_url, alt: 'Question image' })}
    />
  ) : null

  // Rendered inline — NOT as a sub-component — so fileRef is never lost
  const uploadUI = !readOnly && allowImageUpload ? (
    <div className="mt-3">
      <div onPaste={handlePaste} className="outline-none">
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border-2 border-gray-200 text-sm font-bold text-gray-700 hover:border-purple-400 hover:text-purple-700 disabled:opacity-50 transition-colors"
        >
          {uploading
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Uploading…</>
            : <><ImagePlus className="w-4 h-4" /> Attach image</>}
        </button>
        <p className="text-xs text-gray-400 mt-2 font-medium">or paste screenshot</p>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      {uploadError && <p className="text-xs text-red-600 font-semibold mt-1.5">{uploadError}</p>}
    </div>
  ) : null

  // Rendered inline — NOT as a sub-component — so parseAnswerImages closure is stable
  const { plainText, images } = parseAnswerImages(value)

  const answerImages = images.length > 0 ? (
    <div className="mt-3 flex flex-wrap gap-3">
      {images.filter((im, idx, arr) => arr.findIndex(x => x.src === im.src) === idx)
        .map((img, i) => (
        <div key={i} className="relative inline-block group">
          <img
            src={img.src}
            alt={img.alt || 'Attached image'}
            className="rounded-xl border border-gray-200 object-contain max-h-48 max-w-full cursor-pointer hover:opacity-90 transition-opacity"
            onError={e => { e.target.style.display = 'none' }}
            onLoad={e => { e.target.style.display = 'block' }}
            onClick={() => setModalImage({ src: img.src, alt: img.alt || 'Attached image' })}
          />
          {!readOnly && (
              <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                const { plainText: pt, images: imgs } = parseAnswerImages(valueRef.current)
                onChange(rebuildValue(pt, imgs.filter((_, idx) => idx !== i)), false)
              }}
              className="absolute top-1 right-1 bg-black/60 hover:bg-red-600 text-white rounded-full w-5 h-5 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              title="Remove image"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  ) : null

  if (type === QUESTION_TYPES.MULTIPLE_CHOICE && question.options?.length) {
    return (
      <>
        {questionImage}
        <MCQBlock
          questionId={question.id}
          options={question.options}
          value={value}
          onChange={val => !readOnly && onChange(val, false)}
        />
        {modalImage && (
          <ImageModal
            src={modalImage.src}
            alt={modalImage.alt}
            onClose={() => setModalImage(null)}
          />
        )}
      </>
    )
  }

  if (type === QUESTION_TYPES.CHECKBOX && question.options?.length) {
    return (
      <>
        {questionImage}
        <div className="space-y-2">
          {question.options.map((opt, idx) => {
            const isChecked = value && value.includes(opt)
            return (
              <label
                key={idx}
                className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  isChecked ? 'bg-slate-50 border-slate-800' : 'bg-white border-slate-200 hover:bg-slate-50'
                } ${readOnly ? 'pointer-events-none opacity-80' : ''}`}
              >
                <input
                  type="checkbox"
                  name={`checkbox-${question.id}`}
                  checked={isChecked}
                  onChange={(e) => {
                    if (readOnly) return
                    const currentValues = value ? (Array.isArray(value) ? value : value.split(',').filter(Boolean)) : []
                    if (e.target.checked) {
                      onChange([...currentValues, opt].join(','), false)
                    } else {
                      onChange(currentValues.filter(v => v !== opt).join(','), false)
                    }
                  }}
                  className="w-4 h-4"
                />
                <span className="text-base font-semibold">{opt}</span>
              </label>
            )
          })}
        </div>
        {modalImage && (
          <ImageModal
            src={modalImage.src}
            alt={modalImage.alt}
            onClose={() => setModalImage(null)}
          />
        )}
      </>
    )
  }

  if (type === QUESTION_TYPES.TRUE_FALSE) {
    return (
      <>
        {questionImage}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          {['True', 'False'].map(opt => {
            const val = opt.toLowerCase()
            const isChecked = value === val
            return (
              <label
                key={opt}
                className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  isChecked ? 'bg-slate-50 border-slate-800' : 'bg-white border-slate-200 hover:bg-slate-50'
                } ${readOnly ? 'pointer-events-none opacity-80' : ''}`}
              >
                <input
                  type="radio"
                  name={`tf-${question.id}`}
                  checked={isChecked}
                  onChange={() => !readOnly && onChange(val, false)}
                  className="w-4 h-4"
                />
                <span className="text-base font-bold">{opt}</span>
              </label>
            )
          })}
        </div>
        {modalImage && (
          <ImageModal
            src={modalImage.src}
            alt={modalImage.alt}
            onClose={() => setModalImage(null)}
          />
        )}
      </>
    )
  }

  if (type === QUESTION_TYPES.ESSAY) {
    return (
      <>
        {questionImage}
        <EssayBlock
          value={plainText}
          onChange={val => !readOnly && onChange(rebuildValue(val, images), true)}
          readOnly={readOnly}
        />
        {answerImages}
        {uploadUI}
        {modalImage && (
          <ImageModal
            src={modalImage.src}
            alt={modalImage.alt}
            onClose={() => setModalImage(null)}
          />
        )}
      </>
    )
  }

  if (type === QUESTION_TYPES.IMAGE && question.image_url) {
    return (
      <div className="space-y-4">
        {!imgError ? (
          <img
            src={question.image_url}
            alt="Question"
            className="max-w-full rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
            onError={() => setImgError(true)}
            onClick={() => setModalImage({ src: question.image_url, alt: 'Question image' })}
          />
        ) : (
          <div className="p-4 rounded-xl border-2 border-red-200 bg-red-50 text-red-700 text-sm">
            Image failed to load. The storage bucket may not be configured properly.
          </div>
        )}
        <TextAnswerBlock
          value={plainText}
          onChange={val => !readOnly && onChange(rebuildValue(val, images), true)}
          placeholder="Answer based on the image above..."
        />
        {answerImages}
        {uploadUI}
        {modalImage && (
          <ImageModal
            src={modalImage.src}
            alt={modalImage.alt}
            onClose={() => setModalImage(null)}
          />
        )}
      </div>
    )
  }

  // Default: short answer / text
  return (
    <>
      {questionImage}
      <TextAnswerBlock
        value={plainText}
        onChange={val => !readOnly && onChange(rebuildValue(val, images), true)}
        readOnly={readOnly}
      />
      {answerImages}
      {uploadUI}
      {modalImage && (
        <ImageModal
          src={modalImage.src}
          alt={modalImage.alt}
          onClose={() => setModalImage(null)}
        />
      )}
    </>
  )
}