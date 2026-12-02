export const lessonTestJobKey = (lessonId) => `lesson_test_job_${lessonId}`;

export const clearLessonTestSession = (lessonId) => {
  sessionStorage.removeItem(`test_data_lesson_${lessonId}`);
  sessionStorage.removeItem(lessonTestJobKey(lessonId));
};
