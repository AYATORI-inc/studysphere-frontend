import React, { useEffect, useMemo, useState } from 'react';
import {
  bulkAssignCoursesToUsers,
  bulkAssignCurriculumPathsToUsers,
  bulkRemoveCoursesFromUsers,
  getSatelliteAvailableCourses,
  getSatelliteAvailableCurriculumPaths,
  getSatelliteUserCourses,
} from '../../utils/api';

const asList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const StudentCourseAssignmentModal = ({
  isOpen,
  onClose,
  student,
  satelliteId,
  onUpdated,
}) => {
  const [courses, setCourses] = useState([]);
  const [paths, setPaths] = useState([]);
  const [assignedCourseIds, setAssignedCourseIds] = useState(new Set());
  const [query, setQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!satelliteId || !student?.id) return;
    try {
      setLoading(true);
      setError('');
      const [coursesRes, pathsRes, userCoursesRes] = await Promise.all([
        getSatelliteAvailableCourses(satelliteId),
        getSatelliteAvailableCurriculumPaths(satelliteId),
        getSatelliteUserCourses(satelliteId),
      ]);

      const courseList = asList(coursesRes);
      const pathList = asList(pathsRes);
      const assigned = new Set(
        asList(userCoursesRes)
          .filter((row) => String(row.user_id) === String(student.id))
          .map((row) => String(row.course_id))
      );

      setCourses(courseList);
      setPaths(pathList);
      setAssignedCourseIds(assigned);
    } catch (loadError) {
      console.error('コース割当モーダルの取得エラー:', loadError);
      setError(loadError.message || '一覧の取得に失敗しました');
      setCourses([]);
      setPaths([]);
      setAssignedCourseIds(new Set());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedKeys([]);
    setError('');
    load();
  }, [isOpen, satelliteId, student?.id]);

  const items = useMemo(() => {
    const courseItems = courses.map((course) => ({
      key: `course:${course.id}`,
      type: 'course',
      id: course.id,
      title: course.title || `コース${course.id}`,
      description: course.description || '',
      category: course.category || '',
      searchText: [course.title, course.description, course.category].filter(Boolean).join('\n'),
      courseIds: [Number(course.id)],
      assigned: assignedCourseIds.has(String(course.id)),
    }));

    const pathItems = paths.map((path) => {
      const pathCourses = Array.isArray(path.courses) ? path.courses : [];
      const courseIds = pathCourses
        .map((item) => Number(item.course_id || item.id))
        .filter((id) => Number.isFinite(id) && id > 0);
      const allAssigned = courseIds.length > 0 && courseIds.every((id) => assignedCourseIds.has(String(id)));
      return {
        key: `path:${path.id}`,
        type: 'path',
        id: path.id,
        title: path.name || path.title || `パス${path.id}`,
        description: path.description || '',
        category: `コース${courseIds.length}件`,
        searchText: [
          path.name,
          path.title,
          path.description,
          ...pathCourses.map((item) => item.course_title || item.title || ''),
        ].filter(Boolean).join('\n'),
        courseIds,
        assigned: allAssigned,
      };
    });

    return [...courseItems, ...pathItems];
  }, [courses, paths, assignedCourseIds]);

  const visibleItems = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase('ja');
    if (!keyword) return items;
    return items.filter((item) => item.searchText.toLocaleLowerCase('ja').includes(keyword));
  }, [items, query]);

  const toggleKey = (key) => {
    setSelectedKeys((prev) => (
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    ));
  };

  const selectedItems = items.filter((item) => selectedKeys.includes(item.key));

  const handleAdd = async () => {
    if (selectedItems.length === 0) {
      setError('追加するコースまたはカリキュラムパスを選んでください。');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const selectedCourses = selectedItems.filter((item) => item.type === 'course');
      const selectedPaths = selectedItems.filter((item) => item.type === 'path');

      if (selectedCourses.length > 0) {
        const result = await bulkAssignCoursesToUsers(satelliteId, {
          userIds: [Number(student.id)],
          courseIds: selectedCourses.map((item) => Number(item.id)),
        });
        if (result?.success === false) {
          throw new Error(result.message || 'コースの追加に失敗しました。');
        }
      }

      for (const path of selectedPaths) {
        const result = await bulkAssignCurriculumPathsToUsers(satelliteId, {
          userIds: [Number(student.id)],
          curriculumPathId: Number(path.id),
        });
        if (result?.success === false) {
          throw new Error(result.message || 'カリキュラムパスの追加に失敗しました。');
        }
      }

      setSelectedKeys([]);
      await load();
      if (onUpdated) onUpdated();
    } catch (addError) {
      console.error('コース追加エラー:', addError);
      setError(addError.message || '追加に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (selectedItems.length === 0) {
      setError('削除するコースまたはカリキュラムパスを選んでください。');
      return;
    }

    const courseIdSet = new Set();
    selectedItems.forEach((item) => {
      item.courseIds.forEach((id) => courseIdSet.add(Number(id)));
    });
    const courseIds = Array.from(courseIdSet).filter((id) => Number.isFinite(id) && id > 0);
    if (courseIds.length === 0) {
      setError('削除できるコースがありません。');
      return;
    }

    if (!window.confirm(`選択した内容に含まれる ${courseIds.length} 件のコースを、この利用者から外しますか？`)) {
      return;
    }

    try {
      setSaving(true);
      setError('');
      const result = await bulkRemoveCoursesFromUsers(satelliteId, {
        userIds: [Number(student.id)],
        courseIds,
      });
      if (result?.success === false) {
        throw new Error(result.message || 'コースの削除に失敗しました。');
      }
      setSelectedKeys([]);
      await load();
      if (onUpdated) onUpdated();
    } catch (removeError) {
      console.error('コース削除エラー:', removeError);
      setError(removeError.message || '削除に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h3 className="text-xl font-bold text-gray-900">コース・カリキュラムパス追加</h3>
            <p className="mt-1 text-sm text-gray-600">
              {student?.name || '利用者'} に割り当てるコースやパスを選びます。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-8 w-8 items-center justify-center rounded-full text-xl font-bold text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className="border-b border-gray-100 px-6 py-4">
          <label className="block">
            <span className="sr-only">検索</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="コース名、カリキュラムパス名、説明で探す"
              className="w-full rounded-xl border border-indigo-200 bg-white px-4 py-3 text-gray-900 outline-none focus:border-indigo-400"
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-gray-600">読み込み中...</div>
          ) : visibleItems.length === 0 ? (
            <div className="py-12 text-center text-gray-500">該当するコース・パスはありません。</div>
          ) : (
            <ul className="space-y-2">
              {visibleItems.map((item) => {
                const checked = selectedKeys.includes(item.key);
                return (
                  <li key={item.key}>
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${
                      checked ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200 bg-white hover:bg-gray-50'
                    }`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKey(item.key)}
                        className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            item.type === 'path'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}>
                            {item.type === 'path' ? 'カリキュラムパス' : 'コース'}
                          </span>
                          {item.assigned ? (
                            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                              割当済
                            </span>
                          ) : null}
                          <span className="font-semibold text-gray-900">{item.title}</span>
                        </span>
                        {item.category ? (
                          <span className="mt-1 block text-xs text-gray-500">{item.category}</span>
                        ) : null}
                        {item.description ? (
                          <span className="mt-1 block line-clamp-2 text-sm text-gray-600">{item.description}</span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-gray-200 px-6 py-4">
          <div className="text-sm text-gray-600">
            選択中 {selectedKeys.length}件
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50"
            >
              閉じる
            </button>
            <button
              type="button"
              onClick={handleRemove}
              disabled={saving || selectedKeys.length === 0}
              className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {saving ? '処理中...' : '削除'}
            </button>
            <button
              type="button"
              onClick={handleAdd}
              disabled={saving || selectedKeys.length === 0}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? '処理中...' : '追加'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentCourseAssignmentModal;
