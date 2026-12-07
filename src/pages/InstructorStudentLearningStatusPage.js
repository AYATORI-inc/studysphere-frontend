import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import InstructorHeader from '../components/InstructorHeader';
import TestApprovalModal from '../components/student-management/TestApprovalModal';
import SubmissionApprovalModal from '../components/student-management/SubmissionApprovalModal';
import StudentCourseAssignmentModal from '../components/student-management/StudentCourseAssignmentModal';
import { useInstructorGuard } from '../utils/hooks/useAuthGuard';
import { apiGet, getSatelliteUserCourses, getStudentSubmissions } from '../utils/api';

const statusLabel = (status) => {
  switch (status) {
    case 'completed':
      return { text: '完了', className: 'bg-green-100 text-green-800' };
    case 'in_progress':
      return { text: '進行中', className: 'bg-blue-100 text-blue-800' };
    default:
      return { text: '未開始', className: 'bg-gray-100 text-gray-600' };
  }
};

const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
};

const lessonHasAssignment = (lesson) => (
  lesson?.has_assignment === 1
  || lesson?.has_assignment === true
);

const InstructorStudentLearningStatusPage = () => {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useInstructorGuard();
  const [localUser, setLocalUser] = useState(null);
  const [student, setStudent] = useState(null);
  const [progress, setProgress] = useState([]);
  const [assignedCourses, setAssignedCourses] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showTestApprovalModal, setShowTestApprovalModal] = useState(false);
  const [showSubmissionApprovalModal, setShowSubmissionApprovalModal] = useState(false);
  const [showStatusHelpModal, setShowStatusHelpModal] = useState(false);
  const [showCourseAssignmentModal, setShowCourseAssignmentModal] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    const savedSatellite = sessionStorage.getItem('selectedSatellite');
    let locationToUse = null;
    if (savedSatellite) {
      try {
        const parsed = JSON.parse(savedSatellite);
        if (parsed?.id) locationToUse = parsed;
      } catch (parseError) {
        console.error('学習状況: 拠点情報のパースエラー:', parseError);
      }
    }
    if (!locationToUse && currentUser.satellite_id) {
      locationToUse = {
        id: currentUser.satellite_id,
        name: currentUser.satellite_name,
        company_id: currentUser.company_id,
        company_name: currentUser.company_name,
      };
    }
    if (locationToUse) {
      sessionStorage.setItem('selectedSatellite', JSON.stringify(locationToUse));
    }
    setLocalUser({
      ...currentUser,
      location: locationToUse || currentUser.location,
      satellite_id: locationToUse?.id || currentUser.satellite_id,
      satellite_name: locationToUse?.name || currentUser.satellite_name,
      company_id: locationToUse?.company_id || currentUser.company_id,
      company_name: locationToUse?.company_name || currentUser.company_name,
    });
  }, [currentUser]);

  const loadLearningStatus = useCallback(async ({ resetSelection = false } = {}) => {
    if (!localUser?.satellite_id || !studentId) return;

    try {
      setLoading(true);
      setError('');

      const [progressResponse, coursesResponse, submissionsResponse] = await Promise.all([
        apiGet(`/api/test/instructor/student/${studentId}/lesson-progress`),
        getSatelliteUserCourses(localUser.satellite_id),
        getStudentSubmissions(studentId).catch(() => null),
      ]);

      if (!progressResponse?.success) {
        throw new Error(progressResponse?.message || '学習状況の取得に失敗しました');
      }

      const studentData = progressResponse.data?.student || null;
      const progressData = Array.isArray(progressResponse.data?.progress)
        ? progressResponse.data.progress
        : [];

      const courseRows = coursesResponse?.success && Array.isArray(coursesResponse.data)
        ? coursesResponse.data.filter((row) => String(row.user_id) === String(studentId))
        : [];

      const submissionRows = submissionsResponse?.success && Array.isArray(submissionsResponse.data)
        ? submissionsResponse.data
        : [];

      setStudent(studentData);
      setProgress(progressData);
      setAssignedCourses(courseRows);
      setSubmissions(submissionRows);

      if (resetSelection || selectedCourseId == null) {
        if (courseRows.length > 0) {
          setSelectedCourseId(courseRows[0].course_id);
        } else if (progressData.length > 0) {
          const firstTitle = progressData[0].course_title || '不明なコース';
          setSelectedCourseId(`title:${firstTitle}`);
        } else {
          setSelectedCourseId(null);
        }
      }
    } catch (err) {
      console.error('学習状況取得エラー:', err);
      setError(err.message || '学習状況の取得に失敗しました');
      setStudent(null);
      setProgress([]);
      setAssignedCourses([]);
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, [localUser?.satellite_id, studentId, selectedCourseId]);

  useEffect(() => {
    loadLearningStatus({ resetSelection: true });
  }, [localUser?.satellite_id, studentId]);

  const courseSummaries = useMemo(() => {
    const byKey = new Map();

    assignedCourses.forEach((course) => {
      const title = course.course_title || `コース${course.course_id}`;
      const key = `id:${course.course_id}`;
      byKey.set(key, {
        courseId: course.course_id,
        matchTitle: title,
        title,
        category: course.course_category || '',
        curriculumPathName: course.curriculum_path_name || '',
        assignedProgress: Number(course.progress_percentage || 0),
        lessons: [],
      });
    });

    progress.forEach((lesson) => {
      const title = lesson.course_title || '不明なコース';
      let target = Array.from(byKey.values()).find((course) => course.matchTitle === title);
      if (!target) {
        const key = `title:${title}`;
        target = {
          courseId: key,
          matchTitle: title,
          title,
          category: '',
          curriculumPathName: '',
          assignedProgress: null,
          lessons: [],
        };
        byKey.set(key, target);
      }
      target.lessons.push(lesson);
    });

    return Array.from(byKey.values()).map((course) => {
      const total = course.lessons.length;
      const completed = course.lessons.filter((lesson) => lesson.status === 'completed').length;
      const inProgress = course.lessons.filter((lesson) => lesson.status === 'in_progress').length;
      const courseSubmissions = submissions.filter((item) => item.course_title === course.matchTitle);
      const submittedFromProgress = course.lessons.filter((lesson) => lesson.assignment_submitted).length;
      const submitted = Math.max(submittedFromProgress, courseSubmissions.length);
      const computedProgress = total > 0 ? Math.round((completed / total) * 100) : null;
      return {
        ...course,
        totalLessons: total,
        completedLessons: completed,
        inProgressLessons: inProgress,
        submittedAssignments: submitted,
        courseSubmissions,
        progressPercent:
          course.assignedProgress != null && !Number.isNaN(course.assignedProgress)
            ? course.assignedProgress
            : computedProgress,
      };
    });
  }, [assignedCourses, progress, submissions]);

  const selectedCourse = useMemo(() => {
    if (!selectedCourseId) return null;
    return courseSummaries.find((course) => String(course.courseId) === String(selectedCourseId)) || null;
  }, [courseSummaries, selectedCourseId]);

  const submissionByLessonId = useMemo(() => {
    const map = new Map();
    submissions.forEach((item) => {
      map.set(String(item.lesson_id), item);
    });
    return map;
  }, [submissions]);

  const handleLocationChange = (newLocation) => {
    sessionStorage.setItem('selectedSatellite', JSON.stringify(newLocation));
    const updatedUser = {
      ...localUser,
      satellite_id: newLocation.id,
      satellite_name: newLocation.name,
      company_id: newLocation.company_id,
      company_name: newLocation.company_name,
      location: newLocation,
    };
    setLocalUser(updatedUser);
    localStorage.setItem('currentUser', JSON.stringify(updatedUser));
    window.dispatchEvent(new CustomEvent('satelliteChanged', {
      detail: { newLocation },
    }));
  };

  if (!currentUser || !localUser) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <InstructorHeader user={localUser} onLocationChange={handleLocationChange} />
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-indigo-700">学習</p>
            <h1 className="mt-1 text-3xl font-bold text-gray-900">学習状況確認</h1>
            <p className="mt-2 text-gray-600">
              {student
                ? `${student.name}（${student.login_code}）の利用可能コースと進捗を確認します。`
                : '利用者の利用可能コースと進捗を確認します。'}
            </p>
          </div>
          <Link
            to="/instructor/students"
            className="self-start text-sm text-indigo-700 underline underline-offset-4 hover:text-indigo-900"
          >
            利用者管理に戻る
          </Link>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-b-2 border-indigo-600" />
            <p className="text-gray-600">学習状況を読み込み中...</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center">
            <p className="text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => navigate('/instructor/students')}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              利用者管理に戻る
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">利用者情報</h2>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <div className="text-sm text-gray-500">名前</div>
                      <div className="mt-1 font-medium text-gray-900">{student?.name || '-'}</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-500">ログインコード</div>
                      <div className="mt-1 font-mono text-gray-900">{student?.login_code || '-'}</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-500">メールアドレス</div>
                      <div className="mt-1 text-gray-900">{student?.email || '未設定'}</div>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setShowTestApprovalModal(true)}
                    className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
                  >
                    合格承認
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSubmissionApprovalModal(true)}
                    className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700"
                  >
                    提出物確認
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">利用可能コース</h2>
                  <p className="mt-1 text-sm text-gray-600">割り当て済みのコースと、進捗・提出の概要です。</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-gray-500">{courseSummaries.length}件</span>
                  <button
                    type="button"
                    onClick={() => setShowCourseAssignmentModal(true)}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                  >
                    コース・カリキュラムパス追加
                  </button>
                </div>
              </div>

              {courseSummaries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 px-4 py-10 text-center text-gray-500">
                  割り当て済みのコースがありません
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {courseSummaries.map((course) => {
                    const selected = String(course.courseId) === String(selectedCourseId);
                    const percent = course.progressPercent == null ? null : Number(course.progressPercent);
                    return (
                      <button
                        key={course.courseId}
                        type="button"
                        onClick={() => setSelectedCourseId(course.courseId)}
                        className={`rounded-xl border p-4 text-left transition ${
                          selected
                            ? 'border-indigo-300 bg-indigo-50 shadow-sm'
                            : 'border-gray-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold text-gray-900">{course.title}</div>
                            {course.curriculumPathName ? (
                              <div className="mt-1 text-xs text-gray-500">パス: {course.curriculumPathName}</div>
                            ) : null}
                            {course.category ? (
                              <div className="mt-1 text-xs text-gray-500">{course.category}</div>
                            ) : null}
                          </div>
                          <div className="text-sm font-semibold text-indigo-700">
                            {percent == null ? '—' : `${percent}%`}
                          </div>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-200">
                          <div
                            className="h-full rounded-full bg-indigo-500"
                            style={{ width: `${percent == null ? 0 : Math.max(0, Math.min(100, percent))}%` }}
                          />
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-600">
                          <span className="rounded-full bg-gray-100 px-2 py-1">レッスン {course.completedLessons}/{course.totalLessons || '—'}</span>
                          <span className="rounded-full bg-blue-50 px-2 py-1 text-blue-700">進行中 {course.inProgressLessons}</span>
                          <span className="rounded-full bg-purple-50 px-2 py-1 text-purple-700">提出 {course.submittedAssignments}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-gray-900">
                      {selectedCourse ? `${selectedCourse.title} の詳細` : 'レッスン詳細'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowStatusHelpModal(true)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 bg-white text-sm font-semibold text-gray-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                      aria-label="進捗ステータスの説明"
                      title="進捗ステータスの説明"
                    >
                      ?
                    </button>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">進行状況と提出物の有無を確認できます。</p>
                </div>
              </div>

              {!selectedCourse || selectedCourse.lessons.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-gray-300 px-4 py-10 text-center text-gray-500">
                  このコースのレッスン進捗はまだありません
                </div>
              ) : (
                <div className="mt-6 overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">レッスン</th>
                        <th className="px-4 py-3 text-center text-xs font-medium uppercase text-gray-500">進捗</th>
                        <th className="px-4 py-3 text-center text-xs font-medium uppercase text-gray-500">テスト</th>
                        <th className="px-4 py-3 text-center text-xs font-medium uppercase text-gray-500">提出物</th>
                        <th className="px-4 py-3 text-center text-xs font-medium uppercase text-gray-500">完了日</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 bg-white">
                      {selectedCourse.lessons.map((lesson) => {
                        const badge = statusLabel(lesson.status);
                        const hasAssignment = lessonHasAssignment(lesson);
                        const submission = hasAssignment
                          ? submissionByLessonId.get(String(lesson.lesson_id))
                          : null;
                        let submissionLabel = '未提出';
                        let submissionClass = 'text-sm text-gray-400';
                        if (hasAssignment) {
                          if (submission) {
                            if (submission.instructor_approved) {
                              submissionLabel = '承認済み';
                              submissionClass = 'rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-800';
                            } else {
                              submissionLabel = '提出済み・未承認';
                              submissionClass = 'rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800';
                            }
                          } else if (lesson.assignment_submitted) {
                            submissionLabel = '提出済み';
                            submissionClass = 'rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-800';
                          }
                        }
                        return (
                          <tr key={lesson.lesson_id}>
                            <td className="px-4 py-3 text-sm font-medium text-gray-900">{lesson.lesson_title}</td>
                            <td className="px-4 py-3 text-center">
                              <span className={`rounded-full px-2 py-1 text-xs font-semibold ${badge.className}`}>
                                {badge.text}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center text-sm text-gray-700">
                              {lesson.test_score == null ? '-' : `${lesson.test_score}点`}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {hasAssignment ? (
                                <>
                                  <span className={submissionClass}>{submissionLabel}</span>
                                  {submission?.file_name ? (
                                    <div className="mt-1 text-xs text-gray-500">{submission.file_name}</div>
                                  ) : null}
                                </>
                              ) : (
                                <span className="text-sm text-gray-400">-</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center text-sm text-gray-600">
                              {formatDate(lesson.completed_at)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {showStatusHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h3 className="text-xl font-bold text-gray-900">進捗ステータスの説明</h3>
              <button
                type="button"
                onClick={() => setShowStatusHelpModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-xl font-bold text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                aria-label="閉じる"
              >
                ×
              </button>
            </div>
            <div className="space-y-4 px-6 py-5 text-sm leading-6 text-gray-700">
              <div className="rounded-xl border border-gray-200 p-4">
                <div className="mb-2">
                  <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-600">未開始</span>
                </div>
                <p>まだレッスンの学習を始めていない状態です。</p>
              </div>
              <div className="rounded-xl border border-gray-200 p-4">
                <div className="mb-2">
                  <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-800">進行中</span>
                </div>
                <p>レッスンを開き、学習を進めている途中の状態です。テストや提出が終わっていない場合があります。</p>
              </div>
              <div className="rounded-xl border border-gray-200 p-4">
                <div className="mb-2">
                  <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-800">完了</span>
                </div>
                <p>レッスンの学習要件を満たした状態です。合格承認や提出物承認が必要な場合は、上のボタンから確認してください。</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-slate-700">
                <p className="font-medium text-slate-900 mb-1">補足</p>
                <p>「テスト」列は得点、「提出物」列は課題提出があるレッスンのみ未提出／提出済み／未承認／承認済みを表します（課題なしは「-」）。進捗の「完了」と、指導員の最終承認は別です。</p>
              </div>
            </div>
            <div className="border-t border-gray-200 px-6 py-4 text-right">
              <button
                type="button"
                onClick={() => setShowStatusHelpModal(false)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {showTestApprovalModal && student && (
        <TestApprovalModal
          isOpen={showTestApprovalModal}
          onClose={() => setShowTestApprovalModal(false)}
          student={student}
          satelliteId={localUser.satellite_id}
          onApprovalSuccess={() => loadLearningStatus()}
        />
      )}

      {showSubmissionApprovalModal && student && (
        <SubmissionApprovalModal
          isOpen={showSubmissionApprovalModal}
          onClose={() => setShowSubmissionApprovalModal(false)}
          student={student}
          onApprovalSuccess={() => loadLearningStatus()}
        />
      )}

      {showCourseAssignmentModal && student && (
        <StudentCourseAssignmentModal
          isOpen={showCourseAssignmentModal}
          onClose={() => setShowCourseAssignmentModal(false)}
          student={student}
          satelliteId={localUser.satellite_id}
          onUpdated={() => loadLearningStatus()}
        />
      )}
    </div>
  );
};

export default InstructorStudentLearningStatusPage;
