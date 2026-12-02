import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { API_BASE_URL } from '../../config/apiConfig';
import {
  orderedSectionNames,
  sectionNameForNumber,
  sectionNumberFromMarkdown,
} from '../../utils/examSectionName';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
  'Content-Type': 'application/json',
});

const namesOnLesson = (lesson) => {
  if (!Array.isArray(lesson?.sections) || lesson.sections.length === 0) return [];
  return lesson.sections.map((section) => String(section.label || '').trim()).filter(Boolean);
};

const lessonIdFromKey = (key) => {
  const fileName = String(key || '').split('/').pop() || '';
  const match = fileName.match(/^exam-result-(\d+)-(?:lesson|section)-/);
  return match ? Number(match[1]) : null;
};

const fetchSectionNames = async (lesson, resultKey) => {
  const ready = namesOnLesson(lesson);
  if (ready.length > 0) return ready;
  const lessonId = lesson?.id || lessonIdFromKey(resultKey);
  if (!lessonId) return [];
  const response = await fetch(
    `${API_BASE_URL}/api/lesson-text-video-links/lesson/${lessonId}`,
    { headers: authHeaders() }
  );
  if (!response.ok) return [];
  const data = await response.json();
  return orderedSectionNames(data.data);
};

const ExamResultDetailModal = ({ isOpen, onClose, resultKey, lesson = null }) => {
  const [markdownContent, setMarkdownContent] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen || !resultKey) return undefined;
    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        setSectionName('');
        setMarkdownContent('');
        const response = await fetch(
          `${API_BASE_URL}/api/test/learning/exam-result-detail?key=${encodeURIComponent(resultKey)}`,
          { headers: authHeaders() }
        );
        if (!response.ok) throw new Error('試験結果詳細の取得に失敗しました');
        const data = await response.json();
        if (!data.success) throw new Error(data.message || '試験結果詳細の取得に失敗しました');
        const content = data.data?.content || '';
        const number = sectionNumberFromMarkdown(content);
        let name = '';
        if (number) {
          const names = await fetchSectionNames(lesson, resultKey);
          name = sectionNameForNumber(names, number);
        }
        if (cancelled) return;
        setMarkdownContent(content);
        setSectionName(name);
      } catch (loadError) {
        console.error('試験結果詳細取得エラー:', loadError);
        if (!cancelled) setError(loadError.message || '試験結果詳細の取得に失敗しました');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, resultKey, lesson]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-gray-800">テスト結果の詳細</h2>
            {sectionName && (
              <p className="mt-1 text-sm font-medium text-gray-800">{sectionName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-gray-500 hover:text-gray-800"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {loading && <p className="text-sm text-gray-500">読み込み中...</p>}

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
          )}

          {!loading && !error && markdownContent && (
            <div className="text-gray-800">
              <ReactMarkdown
                components={{
                  h1: ({ node, ...props }) => <h1 className="mb-4 border-b border-gray-200 pb-2 text-2xl font-bold text-gray-800" {...props} />,
                  h2: ({ node, ...props }) => <h2 className="mb-3 mt-6 border-b border-gray-200 pb-2 text-xl font-bold text-gray-800" {...props} />,
                  h3: ({ node, ...props }) => <h3 className="mb-2 mt-4 text-lg font-semibold text-gray-800" {...props} />,
                  p: ({ node, ...props }) => <p className="mb-3 text-sm leading-relaxed text-gray-800" {...props} />,
                  ul: ({ node, ...props }) => <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-gray-800" {...props} />,
                  ol: ({ node, ...props }) => <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-gray-800" {...props} />,
                  li: ({ node, ...props }) => <li className="text-gray-800" {...props} />,
                  strong: ({ node, ...props }) => <strong className="font-semibold text-gray-800" {...props} />,
                  hr: ({ node, ...props }) => <hr className="my-6 border-gray-200" {...props} />,
                  blockquote: ({ node, ...props }) => (
                    <blockquote className="my-4 border-l-4 border-gray-200 pl-4 text-sm text-gray-600" {...props} />
                  ),
                  code: ({ node, inline, ...props }) => (
                    inline ? (
                      <code className="rounded bg-gray-100 px-1 py-0.5 font-mono text-sm text-gray-800" {...props} />
                    ) : (
                      <code className="block overflow-x-auto rounded-lg bg-gray-100 p-4 font-mono text-sm text-gray-800" {...props} />
                    )
                  ),
                }}
              >
                {markdownContent}
              </ReactMarkdown>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-gray-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExamResultDetailModal;

