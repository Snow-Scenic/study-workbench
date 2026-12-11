// answer.js — 选项题答题逻辑（单选、判断、英文单选、多选）
'use strict';

function answerPointerX(event) {
    // 键盘和辅助技术触发的 click 没有可用指针坐标，统一从中间展开。
    return event?.detail > 0 && Number.isFinite(event.clientX) ? event.clientX : null;
}

function playOptionTint(options, pointerX) {
    if (!options.length || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let origin = 50;
    if (pointerX !== null) {
        const { left, width } = options[0].getBoundingClientRect();
        if (width > 0) origin = Math.max(0, Math.min(100, (pointerX - left) / width * 100));
    }
    for (const option of options) {
        option.style.setProperty('--option-tint-origin', origin + '%');
        option.classList.add('option-tint-in');
        function clearTint(event) {
            if (event.animationName !== 'optionTintIn') return;
            option.classList.remove('option-tint-in');
            option.style.removeProperty('--option-tint-origin');
            option.removeEventListener('animationend', clearTint);
            option.removeEventListener('animationcancel', clearTint);
        }
        option.addEventListener('animationend', clearTint);
        option.addEventListener('animationcancel', clearTint);
    }
}

function renderAnswerResult(qId, correct, pointerX) {
    finishAnswer(qId, correct);
    renderCurrentQuestion({ animateEntry: false });
    const options = document.querySelectorAll('#questionsContainer .option-item:is(.correct-answer, .wrong-answer)');
    playOptionTint(options, pointerX);
}

function selectOption(eventOrQId, qIdOrOptIdx, optIdxOrType, maybeType) {
    const hasEvent = eventOrQId && typeof eventOrQId === 'object' && eventOrQId.currentTarget;
    const qId = hasEvent ? qIdOrOptIdx : eventOrQId;
    const optIdx = hasEvent ? optIdxOrType : qIdOrOptIdx;
    const type = hasEvent ? maybeType : optIdxOrType;
    if (answeredMap[qId]) return;

    const pointerX = answerPointerX(hasEvent ? eventOrQId : null);
    if (type === 'multi') {
        const selected = answeredMap[qId + '_selected'] || [];
        const existingIndex = selected.indexOf(optIdx);
        if (existingIndex >= 0) selected.splice(existingIndex, 1);
        else selected.push(optIdx);
        answeredMap[qId + '_selected'] = selected;
        renderCurrentQuestion({ animateEntry: false });
        if (existingIndex < 0) {
            const option = document.querySelectorAll('#questionsContainer .option-item')[optIdx];
            if (option) playOptionTint([option], pointerX);
        }
        return;
    }

    const question = practiceQuestions.find(item => item.id === qId);
    answeredMap[qId + '_chosen'] = optIdx;
    renderAnswerResult(qId, optIdx === question.ans, pointerX);
}

function submitMulti(eventOrQId, maybeQId) {
    const hasEvent = eventOrQId && typeof eventOrQId === 'object' && eventOrQId.currentTarget;
    const qId = hasEvent ? maybeQId : eventOrQId;
    if (answeredMap[qId]) return;

    const question = practiceQuestions.find(item => item.id === qId);
    const selected = answeredMap[qId + '_selected'] || [];
    const answers = Array.isArray(question.ans) ? question.ans : [question.ans];
    const orderedSelection = [...selected].sort();
    const orderedAnswers = [...answers].sort();
    const correct = orderedSelection.length === orderedAnswers.length &&
        orderedSelection.every((index, position) => index === orderedAnswers[position]);
    renderAnswerResult(qId, correct, answerPointerX(hasEvent ? eventOrQId : null));
}

window.selectOption = selectOption;
window.submitMulti = submitMulti;

