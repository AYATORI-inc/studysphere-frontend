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

const getSatelliteId = () => {
  const sessionSelectedSatellite = sessionStorage.getItem('selectedSatellite');
  if (sessionSelectedSatellite) {
    try {
      const satelliteData = JSON.parse(sessionSelectedSatellite);
      if (satelliteData?.id) return satelliteData.id;
    } catch (error) {
      console.error('sessionStorageのselectedSatelliteパースエラー:', error);
    }
  }

  const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
  const selectedSatellite = JSON.parse(localStorage.getItem('selectedSatellite') || '{}');
  return selectedSatellite.id || currentUser.satellite_ids?.[0] || currentUser.satellite_id || null;
};

const CourseAssignmentModal = ({
  isOpen,
  onClose,
  students = [],
  instructors = [],
  onCoursesUpdated,
}) => {
  const [courses, setCourses] = useState([]);
  const [paths, setPaths] = useState([]);
  const [userCourses, setUserCourses] = useState([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [studentQuery, setStudentQuery] = useState('');
  const [instructorFilter, setInstructorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [itemQuery, setItemQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const resetState = () => {
    setSelectedStudentIds([]);
    setSelectedKeys([]);
    setStudentQuery('');
    setInstructorFilter('');
    setStatusFilter('all');
    setItemQuery('');
    setError('');
    setMessage('');
  };

  const load = async () => {
    const satelliteId = getSatelliteId();
    if (!satelliteId) {
      setError('拠点情報を取得できませんでした。');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const [coursesRes, pathsRes, userCoursesRes] = await Promise.all([
        getSatelliteAvailableCourses(satelliteId),
        getSatelliteAvailableCurriculumPaths(satelliteId),
        getSatelliteUserCourses(satelliteId),
      ]);
      setCourses(asList(coursesRes));
      setPaths(asList(pathsRes));
      setUserCourses(asList(userCoursesRes));
    } catch (loadError) {
      console.error('学習コースモーダルの取得エラー:', loadError);
      setError(loadError.message || '一覧の取得に失敗しました。');
      setCourses([]);
      setPaths([]);
      setUserCourses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    resetState();
    load();
  }, [isOpen]);

  const filteredStudents = useMemo(() => {
    const keyword = studentQuery.trim().toLocaleLowerCase('ja');
    return students.filter((student) => {
      if (keyword) {
        const haystack = [student.name, student.email, student.instructor_name, student.login_code]
          .filter(Boolean)
          .join('\n')
          .toLocaleLowerCase('ja');
        if (!haystack.includes(keyword)) return false;
      }
      if (instructorFilter && String(student.instructor_id) !== String(instructorFilter)) {
        return false;
      }
      if (statusFilter !== 'all' && String(student.status) !== String(statusFilter)) {
        return false;
      }
      return true;
    });
  }, [students, studentQuery, instructorFilter, statusFilter]);

  const assignedCountByCourseId = useMemo(() => {
    const map = new Map();
    const selected = new Set(selectedStudentIds.map(String));
    userCourses.forEach((row) => {
      if (!selected.has(String(row.user_id))) return;
      const key = String(row.course_id);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [userCourses, selectedStudentIds]);

  const items = useMemo(() => {
    const courseItems = courses.map((course) => ({
      key: `course:${course.id}`,
      type: 'course',
      id: course.id,
      title: course.title || `コース${course.id}`,
      meta: [
        course.category,
        course.lesson_count != null ? `レッスン${course.lesson_count}` : null,
      ].filter(Boolean).join(' / '),
      description: course.description || '',
      searchText: [course.title, course.description, course.category].filter(Boolean).join('\n'),
      courseIds: [Number(course.id)],
      assignedCount: assignedCountByCourseId.get(String(course.id)) || 0,
    }));

    const pathItems = paths.map((path) => {
      const pathCourses = Array.isArray(path.courses) ? path.courses : [];
      const courseIds = pathCourses
        .map((item) => Number(item.course_id || item.id))
        .filter((id) => Number.isFinite(id) && id > 0);
      const assignedCount = selectedStudentIds.length === 0
        ? 0
        : selectedStudentIds.filter((studentId) => (
          courseIds.length > 0
          && courseIds.every((courseId) => (
            userCourses.some((row) => (
              String(row.user_id) === String(studentId)
              && String(row.course_id) === String(courseId)
            ))
          ))
        )).length;

      return {
        key: `path:${path.id}`,
        type: 'path',
        id: path.id,
        title: path.name || path.title || `パス${path.id}`,
        meta: `コース${courseIds.length || path.total_courses || 0}件`,
        description: path.description || '',
        searchText: [
          path.name,
          path.title,
          path.description,
          ...pathCourses.map((item) => item.course_title || item.title || ''),
        ].filter(Boolean).join('\n'),
        courseIds,
        pathCourses,
        assignedCount,
      };
    });

    return [...courseItems, ...pathItems];
  }, [courses, paths, assignedCountByCourseId, selectedStudentIds, userCourses]);

  const visibleItems = useMemo(() => {
    const keyword = itemQuery.trim().toLocaleLowerCase('ja');
    if (!keyword) return items;
    return items.filter((item) => item.searchText.toLocaleLowerCase('ja').includes(keyword));
  }, [items, itemQuery]);

  const selectedItems = items.filter((item) => selectedKeys.includes(item.key));
  const allFilteredSelected = filteredStudents.length > 0
    && filteredStudents.every((student) => selectedStudentIds.includes(student.id));

  const toggleStudent = (studentId) => {
    setSelectedStudentIds((prev) => (
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    ));
  };

  const toggleAllStudents = () => {
    if (allFilteredSelected) {
      const visibleIds = new Set(filteredStudents.map((student) => student.id));
      setSelectedStudentIds((prev) => prev.filter((id) => !visibleIds.has(id)));
      return;
    }
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      filteredStudents.forEach((student) => next.add(student.id));
      return Array.from(next);
    });
  };

  const toggleKey = (key) => {
    setSelectedKeys((prev) => (
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    ));
  };

  const handleClose = () => {
    if (saving) return;
    resetState();
    onClose();
  };

  const handleAdd = async () => {
    if (selectedStudentIds.length === 0) {
      setError('対象の利用者を選択してください。');
      return;
    }
    if (selectedItems.length === 0) {
      setError('追加するコースまたはカリキュラムパスを選んでください。');
      return;
    }

    const satelliteId = getSatelliteId();
    if (!satelliteId) {
      setError('拠点情報を取得できませんでした。');
      return;
    }

    try {
      setSaving(true);
      setError('');
      setMessage('');

      const selectedCourses = selectedItems.filter((item) => item.type === 'course');
      const selectedPaths = selectedItems.filter((item) => item.type === 'path');

      if (selectedCourses.length > 0) {
        const result = await bulkAssignCoursesToUsers(satelliteId, {
          userIds: selectedStudentIds.map(Number),
          courseIds: selectedCourses.map((item) => Number(item.id)),
        });
        if (result?.success === false) {
          throw new Error(result.message || 'コースの追加に失敗しました。');
        }
      }

      for (const path of selectedPaths) {
        const result = await bulkAssignCurriculumPathsToUsers(satelliteId, {
          userIds: selectedStudentIds.map(Number),
          curriculumPathId: Number(path.id),
        });
        if (result?.success === false) {
          throw new Error(result.message || 'カリキュラムパスの追加に失敗しました。');
        }
      }

      setSelectedKeys([]);
      setMessage(`${selectedStudentIds.length}名へ追加しました。`);
      await load();
      if (onCoursesUpdated) onCoursesUpdated();
    } catch (addError) {
      console.error('コース一括追加エラー:', addError);
      setError(addError.message || '追加に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (selectedStudentIds.length === 0) {
      setError('対象の利用者を選択してください。');
      return;
    }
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

    if (!window.confirm(
      `選択した ${selectedStudentIds.length} 名から、コース ${courseIds.length} 件を外しますか？`
    )) {
      return;
    }

    const satelliteId = getSatelliteId();
    if (!satelliteId) {
      setError('拠点情報を取得できませんでした。');
      return;
    }

    try {
      setSaving(true);
      setError('');
      setMessage('');
      const result = await bulkRemoveCoursesFromUsers(satelliteId, {
        userIds: selectedStudentIds.map(Number),
        courseIds,
      });
      if (result?.success === false) {
        throw new Error(result.message || 'コースの削除に失敗しました。');
      }
      setSelectedKeys([]);
      setMessage(`${selectedStudentIds.length}名から削除しました。`);
      await load();
      if (onCoursesUpdated) onCoursesUpdated();
    } catch (removeError) {
      console.error('コース一括削除エラー:', removeError);
      setError(removeError.message || '削除に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-4">
          <div>
            <h3 className="text-xl font-bold text-gray-900">学習コース・カリキュラムパスの一括追加</h3>
            <p className="mt-1 text-sm text-gray-600">
              複数利用者への一括操作です。個別の追加・削除は各利用者の学習状況画面から行えます。
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="flex h-8 w-8 items-center justify-center rounded-full text-xl font-bold text-gray-400 hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-gray-200 lg:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.4fr)] lg:divide-x lg:divide-y-0">
          <section className="flex min-h-0 flex-col">
            <div className="space-y-3 border-b border-gray-100 px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-gray-900">対象利用者</h4>
                <span className="text-xs text-gray-500">
                  選択 {selectedStudentIds.length} / 表示 {filteredStudents.length}
                </span>
              </div>
              <input
                type="search"
                value={studentQuery}
                onChange={(event) => setStudentQuery(event.target.value)}
                placeholder="名前、メール、ログインコードで検索"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={instructorFilter}
                  onChange={(event) => setInstructorFilter(event.target.value)}
                  className="rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                >
                  <option value="">全ての指導員</option>
                  {instructors.map((instructor) => (
                    <option key={instructor.id} value={instructor.id}>
                      {instructor.name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
                >
                  <option value="all">全てのステータス</option>
                  <option value="1">稼働中</option>
                  <option value="0">停止中</option>
                </select>
              </div>
              <button
                type="button"
                onClick={toggleAllStudents}
                disabled={filteredStudents.length === 0}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {allFilteredSelected ? '表示中を全解除' : '表示中を全選択'}
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
              {filteredStudents.length === 0 ? (
                <div className="px-2 py-10 text-center text-sm text-gray-500">
                  該当する利用者がいません
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {filteredStudents.map((student) => {
                    const checked = selectedStudentIds.includes(student.id);
                    return (
                      <li key={student.id}>
                        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 ${
                          checked
                            ? 'border-indigo-300 bg-indigo-50'
                            : 'border-transparent hover:bg-gray-50'
                        }`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudent(student.id)}
                            className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-gray-900">{student.name}</span>
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                student.status === 1
                                  ? 'bg-green-100 text-green-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}>
                                {student.status === 1 ? '稼働中' : '停止中'}
                              </span>
                            </span>
                            <span className="mt-1 block text-xs text-gray-500">
                              担当: {student.instructor_name || '未設定'}
                              {student.login_code ? ` / ${student.login_code}` : ''}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className="flex min-h-0 flex-col">
            <div className="space-y-3 border-b border-gray-100 px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-gray-900">コース・カリキュラムパス</h4>
                <span className="text-xs text-gray-500">選択 {selectedKeys.length}件</span>
              </div>
              <input
                type="search"
                value={itemQuery}
                onChange={(event) => setItemQuery(event.target.value)}
                placeholder="コース名、カリキュラムパス名、説明で探す"
                className="w-full rounded-xl border border-indigo-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
              />
              {selectedStudentIds.length > 0 ? (
                <p className="text-xs text-gray-500">
                  選択中の利用者への割当状況を表示しています。
                </p>
              ) : (
                <p className="text-xs text-amber-700">
                  先に左側で利用者を選ぶと、割当状況と追加・削除が使えます。
                </p>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {error ? (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              ) : null}
              {message ? (
                <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                  {message}
                </div>
              ) : null}

              {loading ? (
                <div className="py-16 text-center text-sm text-gray-600">読み込み中...</div>
              ) : visibleItems.length === 0 ? (
                <div className="py-16 text-center text-sm text-gray-500">
                  該当するコース・パスはありません。
                </div>
              ) : (
                <ul className="space-y-2">
                  {visibleItems.map((item) => {
                    const checked = selectedKeys.includes(item.key);
                    return (
                      <li key={item.key}>
                        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${
                          checked
                            ? 'border-indigo-300 bg-indigo-50'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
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
                              {selectedStudentIds.length > 0 && item.assignedCount > 0 ? (
                                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                                  割当済 {item.assignedCount}/{selectedStudentIds.length}
                                </span>
                              ) : null}
                              <span className="font-semibold text-gray-900">{item.title}</span>
                            </span>
                            {item.meta ? (
                              <span className="mt-1 block text-xs text-gray-500">{item.meta}</span>
                            ) : null}
                            {item.description ? (
                              <span className="mt-1 block line-clamp-2 text-sm text-gray-600">
                                {item.description}
                              </span>
                            ) : null}
                            {item.type === 'path' && item.pathCourses?.length > 0 ? (
                              <span className="mt-2 block text-xs text-gray-500">
                                {item.pathCourses
                                  .map((course) => course.course_title || course.title)
                                  .filter(Boolean)
                                  .join(' / ')}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-6 py-4">
          <div className="text-sm text-gray-600">
            利用者 {selectedStudentIds.length}名 / 項目 {selectedKeys.length}件
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50"
            >
              閉じる
            </button>
            <button
              type="button"
              onClick={handleRemove}
              disabled={saving || selectedStudentIds.length === 0 || selectedKeys.length === 0}
              className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {saving ? '処理中...' : '削除'}
            </button>
            <button
              type="button"
              onClick={handleAdd}
              disabled={saving || selectedStudentIds.length === 0 || selectedKeys.length === 0}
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

export default CourseAssignmentModal;
