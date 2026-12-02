import React, { useState, useEffect } from 'react';

const shuffleQuestion = (question) => {
  const shuffledOptions = [...question.options];
  const correctAnswer = shuffledOptions[question.correctAnswer];
  for (let index = shuffledOptions.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffledOptions[index], shuffledOptions[swap]] = [shuffledOptions[swap], shuffledOptions[index]];
  }
  return {
    ...question,
    options: shuffledOptions,
    correctAnswer: shuffledOptions.findIndex((option) => option === correctAnswer),
    originalCorrectAnswer: question.correctAnswer,
  };
};

const MultipleChoiceTest = ({ 
  testData, 
  onAnswerChange, 
  onComplete, 
  isSubmitting = false,
  hideIntroTitle = false,
  expectedQuestionCount,
  generationStopped = false,
}) => {
  const [answers, setAnswers] = useState({});
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [testStarted, setTestStarted] = useState(false);
  const [shuffledQuestions, setShuffledQuestions] = useState([]);

  // 届いた問題だけを末尾に足す。既に出している問題の順番と選択肢は変えない
  useEffect(() => {
    const incoming = testData?.questions;
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    setShuffledQuestions((current) => {
      const known = new Set(current.map((question) => question.id));
      const fresh = incoming.filter((question) => question && !known.has(question.id));
      if (fresh.length === 0) return current;
      return [...current, ...fresh.map(shuffleQuestion)];
    });
  }, [testData]);

  // 回答の更新（選択クリック）
  const handleAnswerSelect = (questionId, answerIndex) => {
    const newAnswers = {
      ...answers,
      [questionId]: answerIndex
    };
    setAnswers(newAnswers);
    onAnswerChange(newAnswers);
  };

  // 次の問題へ
  const handleNext = () => {
    if (currentQuestionIndex < shuffledQuestions.length - 1) {
      setCurrentQuestionIndex(currentQuestionIndex + 1);
    }
  };

  // 前の問題へ
  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1);
    }
  };

  // 問題番号をクリックして直接移動
  const handleQuestionJump = (index) => {
    setCurrentQuestionIndex(index);
  };

  // テスト提出
  const handleSubmit = () => {
    const answeredCount = Object.keys(answers).length;
    if (answeredCount < shuffledQuestions.length) {
      const confirmSubmit = window.confirm(
        `まだ${shuffledQuestions.length - answeredCount}問が未回答です。\nこのまま提出しますか？`
      );
      if (!confirmSubmit) return;
    }
    
    // シャッフル情報を含めて送信
    const submissionData = {
      answers: answers,
      shuffledQuestions: shuffledQuestions // シャッフルされた問題データを送信
    };
    
    onComplete(submissionData);
  };

  // テスト開始
  const handleStartTest = () => {
    setTestStarted(true);
  };


  // 回答済み問題数
  const answeredCount = Object.keys(answers).length;
  const targetCount = Number.isInteger(expectedQuestionCount) ? expectedQuestionCount : shuffledQuestions.length;
  const moreComing = shuffledQuestions.length < targetCount;
  const currentQuestion = shuffledQuestions[currentQuestionIndex];

  if (!testData) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">テストデータを読み込み中...</p>
        </div>
      </div>
    );
  }

  const startButton = (
    <button
      onClick={handleStartTest}
      className="px-8 py-4 bg-gradient-to-r from-blue-500 to-cyan-600 text-white rounded-xl font-semibold text-lg hover:shadow-lg transform hover:-translate-y-0.5 transition-all duration-200"
    >
      テストを開始する
    </button>
  );

  // テスト開始前の画面
  if (!testStarted) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <div className="bg-white rounded-2xl shadow-xl p-8">
          {hideIntroTitle ? (
            <>
              <div className="mb-8 flex items-start justify-between gap-6">
                {testData.description && (
                  <p className="text-left text-lg text-gray-600">{testData.description}</p>
                )}
                {startButton}
              </div>
              {moreComing && !generationStopped && (
                <p className="-mt-4 mb-8 flex items-center gap-2 text-sm text-gray-500">
                  <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-gray-200 border-t-blue-600" aria-hidden="true" />
                  残り{targetCount - testData.questions.length}問を作成中です。
                </p>
              )}
              {moreComing && generationStopped && (
                <p className="-mt-4 mb-8 text-sm text-gray-500">残りの問題を作成できませんでした。</p>
              )}
            </>
          ) : (
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-gray-800 mb-4">{testData.title}</h2>
              <p className="text-lg text-gray-600 mb-6">{testData.description}</p>
            </div>
          )}

          <section>
            <h3 className="text-lg font-bold text-gray-800">テストの詳細</h3>
            <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                <dt className="text-sm text-gray-500">問題数</dt>
                <dd className="mt-1 text-lg font-semibold text-gray-800">{targetCount}問</dd>
              </div>
              <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                <dt className="text-sm text-gray-500">形式</dt>
                <dd className="mt-1 text-lg font-semibold text-gray-800">4択問題（選択クリック）</dd>
              </div>
            </dl>
          </section>

          <section className="mt-8">
            <h3 className="text-lg font-bold text-gray-800">注意事項</h3>
            <ul className="mt-4 list-disc space-y-2 rounded-xl border border-gray-200 bg-gray-50 px-8 py-3 text-gray-800">
              <li>各問題の選択肢をクリックして回答してください</li>
              <li>回答は自動保存されます</li>
              <li>不合格の場合は再受験可能です</li>
            </ul>
          </section>

          {!hideIntroTitle && (
            <div className="text-center">
              {startButton}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      {/* ヘッダー */}
      <div className="bg-white rounded-xl shadow-lg p-4 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            {!hideIntroTitle && (
              <h2 className="text-xl font-bold text-gray-800">{testData.title}</h2>
            )}
            <p className="flex items-center gap-2 text-sm text-gray-600">
              <span>問題 {currentQuestionIndex + 1} / {targetCount}</span>
              {moreComing && !generationStopped && (
                <span className="inline-flex items-center gap-1.5 text-blue-600">
                  <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
                  残りを作成中
                </span>
              )}
              {moreComing && generationStopped ? '（残りの作成に失敗しました）' : ''}
            </p>
          </div>
          
          <div className="flex items-center gap-6">
            {/* 進捗バー（回答済み問題数に基づく） */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-600">進捗:</span>
              <div className="w-32 bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${targetCount > 0 ? (answeredCount / targetCount) * 100 : 0}%` }}
                ></div>
              </div>
              <span className="text-sm text-gray-600">{targetCount > 0 ? Math.round((answeredCount / targetCount) * 100) : 0}%</span>
            </div>

            {/* 回答済み数 */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-600">回答済み:</span>
              <span className="text-sm font-bold text-blue-600">{answeredCount}/{targetCount}</span>
            </div>

          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* 問題ナビゲーション */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-xl shadow-lg p-4 sticky top-4">
            <h3 className="font-semibold text-gray-800 mb-4">問題一覧</h3>
            <div className="grid grid-cols-5 lg:grid-cols-2 gap-2 justify-items-center">
              {shuffledQuestions.map((_, index) => (
                <button
                  key={index}
                  onClick={() => handleQuestionJump(index)}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-lg p-0 text-sm font-medium leading-none transition-all duration-200 ${
                    index === currentQuestionIndex
                      ? 'bg-blue-500 text-white'
                      : answers[shuffledQuestions[index].id] !== undefined
                      ? 'ss-correct'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {index + 1}
                </button>
              ))}
            </div>
            <div className="mt-4 pt-4 border-t border-gray-200">
              <div className="flex items-center gap-2 text-sm">
                <div className="w-3 h-3 bg-blue-500 rounded"></div>
                <span className="text-gray-600">現在の問題</span>
              </div>
              <div className="flex items-center gap-2 text-sm mt-1">
                <div className="w-3 h-3 rounded ss-correct"></div>
                <span className="text-gray-600">回答済み</span>
              </div>
              <div className="flex items-center gap-2 text-sm mt-1">
                <div className="w-3 h-3 bg-gray-100 rounded"></div>
                <span className="text-gray-600">未回答</span>
              </div>
            </div>
          </div>
        </div>

        {/* 問題表示エリア */}
        <div className="lg:col-span-3">
          <div className="bg-white rounded-xl shadow-lg p-8">
            {currentQuestion && (
              <>
                <div className="mb-8">
                  <div className="flex items-start gap-4 mb-6">
                    <span className="flex-shrink-0 w-10 h-10 bg-gradient-to-r from-blue-500 to-cyan-600 text-white rounded-full flex items-center justify-center font-bold">
                      {currentQuestionIndex + 1}
                    </span>
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-gray-800 leading-relaxed">
                        {currentQuestion.question}
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-3 mb-6">
                    {currentQuestion.options.map((option, index) => {
                      const isSelected = answers[currentQuestion.id] === index;
                      return (
                        <button
                          key={index}
                          onClick={() => handleAnswerSelect(currentQuestion.id, index)}
                          className={`w-full flex items-center p-4 border-2 rounded-xl transition-all duration-200 hover:shadow-md ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50 shadow-md'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center mr-4 font-bold transition-all duration-200 ${
                            isSelected
                              ? 'bg-blue-500 text-white'
                              : 'bg-gray-100 text-gray-600'
                          }`}>
                            {index + 1}
                          </div>
                          <span className={`flex-1 text-left font-medium transition-colors duration-200 ${
                            isSelected
                              ? 'text-black'
                              : 'text-gray-800'
                          }`}>
                            {option}
                          </span>
                          {isSelected && (
                            <div className="ml-2">
                              <svg className="w-6 h-6 text-blue-500" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                              </svg>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ナビゲーションボタン */}
                <div className="flex items-center justify-between pt-6 border-t border-gray-200">
                  <button
                    onClick={handlePrevious}
                    disabled={currentQuestionIndex === 0}
                    className={`px-6 py-3 rounded-lg font-medium transition-all duration-200 ${
                      currentQuestionIndex === 0
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                    }`}
                  >
                    ← 前の問題
                  </button>

                  <div className="flex items-center gap-4">
                    {currentQuestionIndex === shuffledQuestions.length - 1 && moreComing ? (
                      <button
                        type="button"
                        disabled
                        className="cursor-not-allowed rounded-lg bg-gray-100 px-6 py-3 font-medium text-gray-400"
                      >
                        {generationStopped ? (
                          '続きを作成できませんでした'
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-gray-500" aria-hidden="true" />
                            続きを作成中
                          </span>
                        )}
                      </button>
                    ) : currentQuestionIndex === shuffledQuestions.length - 1 ? (
                      <button
                        onClick={handleSubmit}
                        disabled={isSubmitting}
                        className={`px-8 py-3 rounded-lg font-semibold transition-all duration-200 ${
                          isSubmitting
                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                            : 'bg-gradient-to-r from-green-500 to-green-600 text-white hover:shadow-lg transform hover:-translate-y-0.5'
                        }`}
                      >
                        {isSubmitting ? (
                          <div className="flex items-center gap-2">
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                            提出中...
                          </div>
                        ) : (
                          '📝 テストを提出'
                        )}
                      </button>
                    ) : (
                      <button
                        onClick={handleNext}
                        className="px-6 py-3 bg-gradient-to-r from-blue-500 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg transform hover:-translate-y-0.5 transition-all duration-200"
                      >
                        次の問題 →
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MultipleChoiceTest;

