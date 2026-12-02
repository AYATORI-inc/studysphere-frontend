import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/apiConfig';

const formatUploadDate = (value) => {
  if (!value) return '';
  return String(value)
    .replace(/-/g, '/')
    .replace('T', ' ')
    .replace(/\.\d{3}Z?$/, '')
    .replace(/\s+/g, ' ')
    .trim();
};

const isApproved = (file) => file.instructorApproved === 1
  || file.instructorApproved === true
  || file.instructorApproved === '1';

const AssignmentConfirmModal = ({ isOpen, onClose, lesson }) => {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen || !lesson?.id) return undefined;
    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(
          `${API_BASE_URL}/api/learning/lesson/${lesson.id}/uploaded-files`,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
              'Content-Type': 'application/json',
            },
          }
        );
        if (!response.ok) {
          throw new Error('課題の取得に失敗しました');
        }
        const data = await response.json();
        if (!data.success) {
          throw new Error(data.message || '課題の取得に失敗しました');
        }
        if (!cancelled) setFiles(Array.isArray(data.data) ? data.data : []);
      } catch (loadError) {
        console.error('課題確認の取得エラー:', loadError);
        if (!cancelled) setError(loadError.message || '課題の取得に失敗しました');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, lesson]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-gray-800">課題確認</h2>
            {lesson?.title && (
              <p className="mt-1 text-sm text-gray-600">{lesson.title}</p>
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

          {!loading && !error && files.length === 0 && (
            <p className="text-sm text-gray-500">提出されたファイルはありません。</p>
          )}

          {!loading && !error && files.length > 0 && (
            <div className="space-y-3">
              {files.map((file) => {
                const approved = isApproved(file);
                const uploadedAt = formatUploadDate(file.uploadDate);
                return (
                  <div
                    key={file.id}
                    className="rounded-xl border border-gray-200 bg-gray-100 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-800">
                        {approved ? '承認済' : '未承認'}
                      </span>
                      <p className="min-w-0 break-all text-sm font-medium text-gray-800">
                        {file.name || 'ファイル'}
                      </p>
                    </div>
                    {uploadedAt && (
                      <p className="mt-2 text-sm text-gray-600">提出日時 {uploadedAt}</p>
                    )}
                  </div>
                );
              })}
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

export default AssignmentConfirmModal;
