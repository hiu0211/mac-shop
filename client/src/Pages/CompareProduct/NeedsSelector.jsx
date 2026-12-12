import classNames from 'classnames/bind';
import styles from './CompareProduct.module.scss';
import { NEED_OPTIONS } from './needsConstants';

const cx = classNames.bind(styles);

const formatBudgetInput = (value) => {
    if (value === null || value === undefined || value === '') return '';
    const digits = String(value).replace(/\D/g, '');
    if (!digits) return '';
    return Number(digits).toLocaleString('vi-VN');
};

function NeedsSelector({
    selectedNeeds = [],
    budget = '',
    onChangeNeeds,
    onChangeBudget,
    onApply,
    isLoading = false,
}) {
    const handleToggleNeed = (needId) => {
        if (selectedNeeds.includes(needId)) {
            onChangeNeeds(selectedNeeds.filter((item) => item !== needId));
            return;
        }
        if (selectedNeeds.length >= 3) {
            return;
        }
        onChangeNeeds([...selectedNeeds, needId]);
    };

    const handleBudgetChange = (e) => {
        const digits = e.target.value.replace(/\D/g, '');
        onChangeBudget(digits);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        onApply();
    };

    const handleReset = () => {
        onChangeNeeds([]);
        onChangeBudget('');
    };

    const hasDraftSelections = selectedNeeds.length > 0 || Boolean(budget);

    return (
        <form className={cx('needs-panel')} onSubmit={handleSubmit}>
            <div className={cx('needs-header')}>
                <div>
                    <h3>Bạn ưu tiên nhu cầu nào?</h3>
                    <p className={cx('needs-subtitle')}>
                        Chọn tối đa 3 nhu cầu ({selectedNeeds.length}/3) và ngân sách dự kiến để nhận gợi ý phù hợp nhất.
                    </p>
                </div>
                {hasDraftSelections && (
                    <button
                        type="button"
                        className={cx('needs-reset-btn')}
                        onClick={handleReset}
                    >
                        Xóa lựa chọn
                    </button>
                )}
            </div>

            <div className={cx('needs-chips')} role="group" aria-label="Chọn nhu cầu sử dụng">
                {NEED_OPTIONS.map((option) => {
                    const isSelected = selectedNeeds.includes(option.id);
                    const isDisabled = !isSelected && selectedNeeds.length >= 3;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            className={cx('need-chip', {
                                active: isSelected,
                                disabled: isDisabled,
                            })}
                            aria-pressed={isSelected}
                            disabled={isDisabled}
                            onClick={() => handleToggleNeed(option.id)}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>

            <div className={cx('needs-controls')}>
                <label className={cx('budget-field')}>
                    <span>Ngân sách tối đa (tùy chọn):</span>
                    <div className={cx('budget-input-wrap')}>
                        <input
                            type="text"
                            inputMode="numeric"
                            placeholder="VD: 15.000.000"
                            value={formatBudgetInput(budget)}
                            onChange={handleBudgetChange}
                            className={cx('budget-input')}
                        />
                        <span className={cx('budget-currency')}>VND</span>
                    </div>
                </label>

                <button
                    type="submit"
                    className={cx('needs-apply-btn')}
                    disabled={isLoading}
                >
                    {isLoading ? 'Đang phân tích...' : 'So sánh theo nhu cầu'}
                </button>
            </div>
        </form>
    );
}

export default NeedsSelector;
