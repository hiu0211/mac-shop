import classNames from 'classnames/bind';
import axios from 'axios';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import Header from '../../Components/Header/Header';
import {
    requestCompareProduct,
    requestCompareSpecs,
    requestGetProductById,
} from '../../Config/request';
import NeedsSelector from './NeedsSelector';
import { NEED_LABEL_MAP, NEED_OPTIONS } from './needsConstants';
import ProductSummary from './ProductSummary';
import styles from './CompareProduct.module.scss';

const cx = classNames.bind(styles);

const VALID_NEED_IDS = new Set(NEED_OPTIONS.map((item) => item.id));
const GROUP_ORDER = ['Hiệu năng', 'Màn hình', 'Camera', 'Pin & sạc', 'Thiết kế', 'Kết nối', 'Khác'];

const isCanceledError = (err) =>
    axios.isCancel(err) || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError';

const parseNeedsParam = (rawNeeds) => {
    if (!rawNeeds) return [];
    const seen = new Set();
    const result = [];
    for (const part of String(rawNeeds).split(',')) {
        const normalized = part.trim().toLowerCase();
        if (!VALID_NEED_IDS.has(normalized) || seen.has(normalized)) continue;
        seen.add(normalized);
        result.push(normalized);
        if (result.length >= 3) break;
    }
    return result;
};

const parseBudgetParam = (rawBudget) => {
    if (!rawBudget) return null;
    const digits = String(rawBudget).replace(/\D/g, '');
    if (!digits) return null;
    const num = Number(digits);
    return Number.isInteger(num) && num > 0 ? num : null;
};

function CompareProduct() {
    const { id1, id2 } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();

    const needsQueryValue = searchParams.get('needs') || '';
    const budgetQueryValue = searchParams.get('budget') || '';

    const appliedNeeds = useMemo(() => parseNeedsParam(needsQueryValue), [needsQueryValue]);
    const appliedBudget = useMemo(() => parseBudgetParam(budgetQueryValue), [budgetQueryValue]);
    const appliedNeedsKey = appliedNeeds.join(',');

    const [draftNeeds, setDraftNeeds] = useState(appliedNeeds);
    const [draftBudget, setDraftBudget] = useState(appliedBudget ? String(appliedBudget) : '');

    const [product1, setProduct1] = useState({});
    const [product2, setProduct2] = useState({});
    const [specsData, setSpecsData] = useState(null);
    const [compare, setCompare] = useState(null);

    const [isSpecsLoading, setIsSpecsLoading] = useState(true);
    const [isLoading, setIsLoading] = useState(true);
    const [aiStatus, setAiStatus] = useState('loading');
    const [error, setError] = useState(null);
    const [aiError, setAiError] = useState(null);
    const [retryTick, setRetryTick] = useState(0);

    const [onlyDifferences, setOnlyDifferences] = useState(false);
    const [collapsedGroups, setCollapsedGroups] = useState({});

    const compareRef = useRef(null);

    useEffect(() => {
        setDraftNeeds(appliedNeeds);
        setDraftBudget(appliedBudget ? String(appliedBudget) : '');
    }, [appliedNeeds, appliedBudget]);

    useEffect(() => {
        if (!id1 || !id2) return undefined;

        const controller = new AbortController();
        let cancelled = false;

        const fetchProducts = async () => {
            try {
                const [res1, res2] = await Promise.all([
                    requestGetProductById(id1, { signal: controller.signal }),
                    requestGetProductById(id2, { signal: controller.signal }),
                ]);
                if (cancelled) return;
                setProduct1(res1?.metadata || {});
                setProduct2(res2?.metadata || {});
            } catch (err) {
                if (cancelled || isCanceledError(err)) return;
                // Chi tiết lỗi ID được xử lý thống nhất qua API compare
            }
        };

        fetchProducts();
        compareRef.current?.scrollIntoView({ behavior: 'smooth' });

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [id1, id2]);

    useEffect(() => {
        if (!id1 || !id2) return undefined;

        const controller = new AbortController();
        let cancelled = false;
        const needsList = appliedNeedsKey ? appliedNeedsKey.split(',') : [];
        const params = { needs: needsList, budget: appliedBudget };

        setError(null);
        setAiError(null);
        setSpecsData(null);
        setCompare(null);
        setIsSpecsLoading(true);
        setIsLoading(true);
        setAiStatus('loading');

        const fetchSpecsPhase = async () => {
            try {
                const res = await requestCompareSpecs(id1, id2, params, { signal: controller.signal });
                if (cancelled) return;
                setSpecsData(res);
            } catch (err) {
                if (cancelled || isCanceledError(err)) return;
                setError(err?.response?.data?.message || 'Không thể tải thông số so sánh sản phẩm.');
            } finally {
                if (!cancelled) {
                    setIsSpecsLoading(false);
                }
            }
        };

        const fetchAIPhase = async () => {
            try {
                const res = await requestCompareProduct(id1, id2, params, { signal: controller.signal });
                if (cancelled) return;
                setCompare(res);
                setAiStatus(res?.aiStatus || 'ok');
            } catch (err) {
                if (cancelled || isCanceledError(err)) return;
                setAiError(err?.response?.data?.message || 'Không thể phân tích AI lúc này. Vui lòng thử lại.');
                setAiStatus('failed');
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        };

        fetchSpecsPhase();
        fetchAIPhase();

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [id1, id2, appliedNeedsKey, appliedBudget, retryTick]);

    const handleApplyNeeds = () => {
        const nextParams = new URLSearchParams();
        if (draftNeeds.length > 0) {
            nextParams.set('needs', draftNeeds.join(','));
        }
        const parsedBudget = parseBudgetParam(draftBudget);
        if (parsedBudget) {
            nextParams.set('budget', String(parsedBudget));
        }

        if (nextParams.toString() !== searchParams.toString()) {
            setSearchParams(nextParams);
        } else {
            setRetryTick((prev) => prev + 1);
        }
    };

    const handleRetry = () => {
        setRetryTick((prev) => prev + 1);
    };

    const handleToggleGroup = (groupName) => {
        setCollapsedGroups((prev) => ({
            ...prev,
            [groupName]: !prev[groupName],
        }));
    };

    const activeMeta = compare?.meta || specsData?.meta || null;
    const activeSpecs = useMemo(() => {
        if (Array.isArray(compare?.specComparison)) {
            return compare.specComparison;
        }
        if (Array.isArray(specsData?.specComparison)) {
            return specsData.specComparison;
        }
        return [];
    }, [compare, specsData]);

    const groupedSpecs = useMemo(() => {
        const filtered = onlyDifferences
            ? activeSpecs.filter(
                  (spec) =>
                      !(
                          spec.winner === 0 &&
                          String(spec.value1 ?? '').trim() === String(spec.value2 ?? '').trim()
                      ),
              )
            : activeSpecs;

        const bucket = new Map();
        for (const spec of filtered) {
            const groupName = spec.group || 'Khác';
            if (!bucket.has(groupName)) {
                bucket.set(groupName, []);
            }
            bucket.get(groupName).push(spec);
        }

        const orderedGroups = [];
        for (const name of GROUP_ORDER) {
            if (bucket.has(name)) {
                orderedGroups.push({ name, items: bucket.get(name) });
                bucket.delete(name);
            }
        }
        for (const [name, items] of bucket.entries()) {
            orderedGroups.push({ name, items });
        }

        return orderedGroups;
    }, [activeSpecs, onlyDifferences]);

    const product1Name = compare?.quickSummary?.product1?.name || product1?.name || 'Sản phẩm 1';
    const product2Name = compare?.quickSummary?.product2?.name || product2?.name || 'Sản phẩm 2';

    const showAIContent = !isLoading && aiStatus === 'ok' && Boolean(compare);
    const showAIFailedBanner = !isLoading && aiStatus === 'failed' && !error;

    const renderPriceDiffText = (priceDiff) => {
        if (!priceDiff) return null;
        const amount = Number(priceDiff.amount || 0);
        if (amount === 0 || priceDiff.cheaperProduct === 0) {
            return 'Hai sản phẩm có mức giá ngang nhau.';
        }
        const cheaperName = priceDiff.cheaperProduct === 1 ? product1Name : product2Name;
        return `${cheaperName} rẻ hơn ${amount.toLocaleString('vi-VN')} đ`;
    };

    return (
        <div className={cx('wrapper')}>
            <header>
                <Header />
            </header>

            <main className={cx('main')}>
                <div className={cx('inner')}>
                    <ProductSummary product={product1} />
                    <ProductSummary product={product2} />
                </div>

                <div className={cx('compare-list')} ref={compareRef}>
                    <div className={cx('container')}>
                        <NeedsSelector
                            selectedNeeds={draftNeeds}
                            budget={draftBudget}
                            onChangeNeeds={setDraftNeeds}
                            onChangeBudget={setDraftBudget}
                            onApply={handleApplyNeeds}
                            isLoading={isLoading}
                        />

                        <div className={cx('response')}>
                            {error && !specsData ? (
                                <div className={cx('status-banner', 'error-banner')}>
                                    <p>{error}</p>
                                    <button type="button" className={cx('retry-btn')} onClick={handleRetry}>
                                        Thử lại
                                    </button>
                                </div>
                            ) : (
                                <div className={cx('ai-comparison')}>
                                    {/* 1. Cảnh báo khác loại */}
                                    {activeMeta?.sameCategory === false && (
                                        <div className={cx('status-banner', 'warning-banner')}>
                                            <p>
                                                Hai sản phẩm thuộc hai loại khác nhau. Bảng điểm theo nhu cầu không áp dụng cho cặp sản phẩm này, bạn vẫn có thể tham khảo bảng thông số và nhận xét chi tiết bên dưới.
                                            </p>
                                        </div>
                                    )}

                                    {/* Trạng thái AI lỗi hoặc bị giới hạn */}
                                    {showAIFailedBanner && (
                                        <div className={cx('status-banner', 'warning-banner')}>
                                            <p>
                                                {aiError || 'Chưa phân tích được bằng AI, vẫn hiển thị thông số'}
                                            </p>
                                            <button type="button" className={cx('retry-btn')} onClick={handleRetry}>
                                                Thử lại
                                            </button>
                                        </div>
                                    )}

                                    {/* Pha 2 đang tải AI */}
                                    {isLoading && (
                                        <div className={cx('loading-container')}>
                                            <div className={cx('loading-animation')}>
                                                <div className={cx('phone-1')}></div>
                                                <div className={cx('vs')}>VS</div>
                                                <div className={cx('phone-2')}></div>
                                            </div>
                                            <p className={cx('loading-text')}>
                                                {isSpecsLoading
                                                    ? 'Đang tải thông số và phân tích AI...'
                                                    : 'Đang phân tích chuyên sâu bằng AI...'}
                                            </p>
                                        </div>
                                    )}

                                    {/* 2. 3 khác biệt chính */}
                                    {showAIContent && Array.isArray(compare?.keyDifferences) && compare.keyDifferences.length > 0 && (
                                        <div className={cx('key-differences-section')}>
                                            <h3>3 khác biệt chính</h3>
                                            <ul className={cx('key-differences-list')}>
                                                {compare.keyDifferences.map((diffItem, idx) => (
                                                    <li key={idx}>
                                                        <span className={cx('diff-index')}>{idx + 1}</span>
                                                        <span>{diffItem}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {/* 3. Thẻ điểm theo nhu cầu + vượt ngân sách + chênh lệch giá */}
                                    {activeMeta && (showAIContent && compare?.weighted ? (
                                        <div className={cx('weighted-section')}>
                                            <div className={cx('weighted-header')}>
                                                <h3>Điểm phù hợp theo nhu cầu</h3>
                                                <div className={cx('applied-needs-tags')}>
                                                    {compare.weighted.needsApplied?.map((needId) => (
                                                        <span key={needId} className={cx('applied-need-tag')}>
                                                            {needId === 'balanced' ? 'Cân bằng (mặc định)' : NEED_LABEL_MAP[needId] || needId}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className={cx('weighted-cards')}>
                                                <div
                                                    className={cx('weighted-card', {
                                                        recommended: compare.weighted.recommendation === 1,
                                                    })}
                                                >
                                                    <div className={cx('weighted-card-top')}>
                                                        <h4>{product1Name}</h4>
                                                        <div className={cx('weighted-badges')}>
                                                            {compare.weighted.recommendation === 1 && (
                                                                <span className={cx('badge', 'badge-recommend')}>Phù hợp hơn</span>
                                                            )}
                                                            {activeMeta.overBudget?.product1 && (
                                                                <span className={cx('badge', 'badge-overbudget')}>Vượt ngân sách</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className={cx('weighted-score')}>
                                                        <span>{compare.weighted.product1}</span>
                                                        <small>/ 10</small>
                                                    </div>
                                                </div>

                                                <div
                                                    className={cx('weighted-card', {
                                                        recommended: compare.weighted.recommendation === 2,
                                                    })}
                                                >
                                                    <div className={cx('weighted-card-top')}>
                                                        <h4>{product2Name}</h4>
                                                        <div className={cx('weighted-badges')}>
                                                            {compare.weighted.recommendation === 2 && (
                                                                <span className={cx('badge', 'badge-recommend')}>Phù hợp hơn</span>
                                                            )}
                                                            {activeMeta.overBudget?.product2 && (
                                                                <span className={cx('badge', 'badge-overbudget')}>Vượt ngân sách</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className={cx('weighted-score')}>
                                                        <span>{compare.weighted.product2}</span>
                                                        <small>/ 10</small>
                                                    </div>
                                                </div>
                                            </div>

                                            {activeMeta.priceDiff && (
                                                <p className={cx('price-diff-note')}>{renderPriceDiffText(activeMeta.priceDiff)}</p>
                                            )}
                                        </div>
                                    ) : (activeMeta.overBudget || activeMeta.priceDiff) ? (
                                        <div className={cx('price-meta-strip')}>
                                            {activeMeta.priceDiff && (
                                                <span className={cx('price-diff-note')}>{renderPriceDiffText(activeMeta.priceDiff)}</span>
                                            )}
                                            <div className={cx('weighted-badges')}>
                                                {activeMeta.overBudget?.product1 && (
                                                    <span className={cx('badge', 'badge-overbudget')}>
                                                        {product1Name}: Vượt ngân sách
                                                    </span>
                                                )}
                                                {activeMeta.overBudget?.product2 && (
                                                    <span className={cx('badge', 'badge-overbudget')}>
                                                        {product2Name}: Vượt ngân sách
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    ) : null)}

                                    {/* 4. Ưu / nhược điểm */}
                                    {showAIContent && compare?.quickSummary && (
                                        <div className={cx('quick-summary')}>
                                            <div className={cx('product-col')}>
                                                <h3>{product1Name}</h3>
                                                <div className={cx('pros-cons')}>
                                                    <h4>Ưu điểm</h4>
                                                    <ul>
                                                        {(compare.quickSummary.product1?.pros || []).map((pro, idx) => (
                                                            <li key={idx}>
                                                                <span className={cx('icon', 'pro')}>✅</span> {pro}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                    <h4>Nhược điểm</h4>
                                                    <ul>
                                                        {(compare.quickSummary.product1?.cons || []).map((con, idx) => (
                                                            <li key={idx}>
                                                                <span className={cx('icon', 'con')}>❌</span> {con}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            </div>

                                            <div className={cx('product-col')}>
                                                <h3>{product2Name}</h3>
                                                <div className={cx('pros-cons')}>
                                                    <h4>Ưu điểm</h4>
                                                    <ul>
                                                        {(compare.quickSummary.product2?.pros || []).map((pro, idx) => (
                                                            <li key={idx}>
                                                                <span className={cx('icon', 'pro')}>✅</span> {pro}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                    <h4>Nhược điểm</h4>
                                                    <ul>
                                                        {(compare.quickSummary.product2?.cons || []).map((con, idx) => (
                                                            <li key={idx}>
                                                                <span className={cx('icon', 'con')}>❌</span> {con}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {/* 5. Thanh điểm + reasons */}
                                    {showAIContent && compare?.scores && Array.isArray(compare.scores.categories) && (
                                        <div className={cx('score-section')}>
                                            <h3>Điểm Đánh Giá</h3>
                                            <div className={cx('score-legend')}>
                                                <div className={cx('legend-item')}>
                                                    <div className={cx('legend-dot', 'prod1')}></div>
                                                    <span>{product1Name}</span>
                                                </div>
                                                <div className={cx('legend-item')}>
                                                    <div className={cx('legend-dot', 'prod2')}></div>
                                                    <span>{product2Name}</span>
                                                </div>
                                            </div>
                                            <div className={cx('score-chart')}>
                                                {compare.scores.categories.map((cat, idx) => {
                                                    const s1 = Number(compare.scores.product1Scores?.[idx] ?? 0);
                                                    const s2 = Number(compare.scores.product2Scores?.[idx] ?? 0);
                                                    const reason = compare.scores.reasons?.[idx];
                                                    return (
                                                        <div key={cat || idx} className={cx('score-row')}>
                                                            <span className={cx('score-label')}>{cat}</span>
                                                            <div className={cx('score-bars')}>
                                                                <div className={cx('bar-wrapper')}>
                                                                    <div
                                                                        className={cx('bar', 'prod1')}
                                                                        style={{ width: `${Math.min(100, Math.max(0, (s1 / 10) * 100))}%` }}
                                                                    >
                                                                        <span className={cx('score-value')}>{s1}</span>
                                                                    </div>
                                                                </div>
                                                                <div className={cx('bar-wrapper')}>
                                                                    <div
                                                                        className={cx('bar', 'prod2')}
                                                                        style={{ width: `${Math.min(100, Math.max(0, (s2 / 10) * 100))}%` }}
                                                                    >
                                                                        <span className={cx('score-value')}>{s2}</span>
                                                                    </div>
                                                                </div>
                                                                {reason && <p className={cx('score-reason')}>{reason}</p>}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* 6. Bảng thông số (hiển thị ngay từ pha 1) */}
                                    {!isSpecsLoading && activeSpecs.length > 0 && (
                                        <div className={cx('spec-section')}>
                                            <div className={cx('spec-section-header')}>
                                                <h3>So sánh thông số chi tiết</h3>
                                                <label className={cx('diff-filter-toggle')}>
                                                    <input
                                                        type="checkbox"
                                                        checked={onlyDifferences}
                                                        onChange={(e) => setOnlyDifferences(e.target.checked)}
                                                    />
                                                    <span>Chỉ hiện điểm khác biệt</span>
                                                </label>
                                            </div>

                                            <div className={cx('spec-table-wrapper')}>
                                                <table className={cx('spec-table')}>
                                                    <thead>
                                                        <tr>
                                                            <th>Tiêu chí</th>
                                                            <th>{product1Name}</th>
                                                            <th>{product2Name}</th>
                                                        </tr>
                                                    </thead>
                                                    {groupedSpecs.length > 0 ? (
                                                        groupedSpecs.map((group) => {
                                                            const isCollapsed = Boolean(collapsedGroups[group.name]);
                                                            return (
                                                                <tbody key={group.name}>
                                                                    <tr className={cx('spec-group-row')}>
                                                                        <th colSpan={3}>
                                                                            <button
                                                                                type="button"
                                                                                className={cx('spec-group-btn')}
                                                                                aria-expanded={!isCollapsed}
                                                                                onClick={() => handleToggleGroup(group.name)}
                                                                            >
                                                                                <span>{isCollapsed ? '▸' : '▾'} {group.name}</span>
                                                                                <span className={cx('spec-group-count')}>({group.items.length})</span>
                                                                            </button>
                                                                        </th>
                                                                    </tr>
                                                                    {!isCollapsed &&
                                                                        group.items.map((spec, idx) => (
                                                                            <tr key={spec.key || idx}>
                                                                                <td className={cx('spec-label')}>{spec.label}</td>
                                                                                <td className={cx({ winner: spec.winner === 1 })}>
                                                                                    <span className={cx('spec-value')}>{spec.value1}</span>
                                                                                    {spec.winner === 1 && spec.diff && (
                                                                                        <span className={cx('spec-diff')}>{spec.diff}</span>
                                                                                    )}
                                                                                </td>
                                                                                <td className={cx({ winner: spec.winner === 2 })}>
                                                                                    <span className={cx('spec-value')}>{spec.value2}</span>
                                                                                    {spec.winner === 2 && spec.diff && (
                                                                                        <span className={cx('spec-diff')}>{spec.diff}</span>
                                                                                    )}
                                                                                </td>
                                                                            </tr>
                                                                        ))}
                                                                </tbody>
                                                            );
                                                        })
                                                    ) : (
                                                        <tbody>
                                                            <tr>
                                                                <td colSpan={3} className={cx('spec-empty')}>
                                                                    Không có thông số khác biệt nào giữa 2 sản phẩm.
                                                                </td>
                                                            </tr>
                                                        </tbody>
                                                    )}
                                                </table>
                                            </div>
                                        </div>
                                    )}

                                    {/* 7. Verdict */}
                                    {showAIContent && compare?.verdict && (
                                        <div className={cx('verdict-box')}>
                                            <div className={cx('verdict', 'prod1')}>
                                                <h4>Nên chọn {product1Name} nếu:</h4>
                                                <p>{compare.verdict.buyProduct1If}</p>
                                            </div>
                                            <div className={cx('verdict', 'prod2')}>
                                                <h4>Nên chọn {product2Name} nếu:</h4>
                                                <p>{compare.verdict.buyProduct2If}</p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}

export default CompareProduct;
