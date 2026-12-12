import classNames from 'classnames/bind';
import styles from './Category.module.scss';
import Header from '../../Components/Header/Header';
import Footer from '../../Components/Footer/Footer';

import { Slider, Pagination, Popover, Empty, Spin } from 'antd';
import {
    FilterOutlined,
    SortDescendingOutlined,
    SortAscendingOutlined,
    AppstoreOutlined,
    SwapOutlined,
    CloseCircleOutlined,
    HomeOutlined,
} from '@ant-design/icons';
import CardBody from '../../Components/CardBody/CardBody';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    requestFilterProduct,
    requestGetBrands,
    requestGetCategories,
} from '../../Config/request';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';

const cx = classNames.bind(styles);

const DEFAULT_PRICE_RANGE = [0, 100000000];

const DEFAULT_FILTERS = {
    priceRange: DEFAULT_PRICE_RANGE,
    pricedes: undefined,
    brand: 'all',
    category: undefined,
};

const PRICE_PRESETS = [
    { label: 'Dưới 5 triệu', range: [0, 5000000] },
    { label: '5 - 10 triệu', range: [5000000, 10000000] },
    { label: '10 - 20 triệu', range: [10000000, 20000000] },
    { label: '20 - 30 triệu', range: [20000000, 30000000] },
    { label: 'Trên 30 triệu', range: [30000000, 100000000] },
];

const SORT_OPTIONS = [
    { value: 'default', label: 'Phổ biến', icon: <AppstoreOutlined /> },
    { value: 'desc', label: 'Giá Cao - Thấp', icon: <SortDescendingOutlined /> },
    { value: 'asc', label: 'Giá Thấp - Cao', icon: <SortAscendingOutlined /> },
];

const normalizeKey = (value = '') => String(value || '').trim().toLowerCase();

const isPriceRangeFiltered = (range = DEFAULT_PRICE_RANGE) =>
    Array.isArray(range) &&
    range.length === 2 &&
    (range[0] !== DEFAULT_PRICE_RANGE[0] || range[1] !== DEFAULT_PRICE_RANGE[1]);

const parsePriceRange = (raw) => {
    if (!raw) return DEFAULT_PRICE_RANGE;

    try {
        const parsed = JSON.parse(raw);
        if (
            Array.isArray(parsed) &&
            parsed.length === 2 &&
            Number.isFinite(Number(parsed[0])) &&
            Number.isFinite(Number(parsed[1]))
        ) {
            const min = Math.max(0, Number(parsed[0]));
            const max = Math.max(min, Number(parsed[1]));
            return [min, max];
        }
    } catch (error) {
        console.error('Error parsing priceRange from URL:', error);
    }

    return DEFAULT_PRICE_RANGE;
};

const formatMillionLabel = (amount) => {
    const millions = Number(amount || 0) / 1000000;
    return Number.isInteger(millions) ? `${millions}tr` : `${millions.toFixed(1)}tr`;
};

function Category() {
    const [dataProduct, setDataProduct] = useState([]);
    const [loading, setLoading] = useState(true);
    const [productCompare, setProductCompare] = useState([]);
    const [brands, setBrands] = useState([]);
    const [categories, setCategories] = useState([]);
    const [metaLoaded, setMetaLoaded] = useState(false);
    const [tempPriceRange, setTempPriceRange] = useState(DEFAULT_PRICE_RANGE);
    const [pricePopoverOpen, setPricePopoverOpen] = useState(false);
    const [totalProducts, setTotalProducts] = useState(0);
    const [checkSelectCompare, setCheckSelectCompare] = useState(false);

    const [searchParams, setSearchParams] = useSearchParams();
    const navigate = useNavigate();
    const wrapperRef = useRef(null);
    const fetchRequestIdRef = useRef(0);

    const filters = useMemo(() => {
        const urlCategory = (searchParams.get('category') || '').trim();
        const urlBrand = (searchParams.get('brand') || '').trim();
        const urlSort = (searchParams.get('pricedes') || '').trim();
        const urlPriceRange = searchParams.get('priceRange');

        return {
            category: urlCategory && urlCategory !== 'all' ? urlCategory : undefined,
            brand: urlBrand && urlBrand !== 'all' ? urlBrand : 'all',
            pricedes: urlSort === 'asc' || urlSort === 'desc' ? urlSort : undefined,
            priceRange: parsePriceRange(urlPriceRange),
        };
    }, [searchParams]);

    const currentPage = useMemo(() => {
        const rawPage = Number(searchParams.get('page'));
        return Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
    }, [searchParams]);

    const selectedCategory = useMemo(
        () =>
            categories.find(
                (cat) => cat._id === filters.category || cat.slug === filters.category,
            ) || null,
        [categories, filters.category],
    );

    const visibleBrands = useMemo(() => {
        if (!filters.category) {
            return brands;
        }

        if (!metaLoaded || !selectedCategory || !Array.isArray(selectedCategory.brands)) {
            return [];
        }

        const categoryBrandSet = new Set(
            selectedCategory.brands.map((b) => normalizeKey(b)).filter(Boolean),
        );

        return brands.filter((brand) => categoryBrandSet.has(normalizeKey(brand?.name)));
    }, [brands, filters.category, metaLoaded, selectedCategory]);

    const buildSearchParams = useCallback((nextFilters, page = 1) => {
        const params = new URLSearchParams();

        if (nextFilters.category) {
            params.set('category', nextFilters.category);
        }

        if (nextFilters.brand && nextFilters.brand !== 'all') {
            params.set('brand', nextFilters.brand);
        }

        if (nextFilters.pricedes) {
            params.set('pricedes', nextFilters.pricedes);
        }

        if (isPriceRangeFiltered(nextFilters.priceRange)) {
            params.set('priceRange', JSON.stringify(nextFilters.priceRange));
        }

        if (page > 1) {
            params.set('page', String(page));
        }

        return params;
    }, []);

    const fetchProducts = useCallback(async (nextFilters, page = 1) => {
        const requestId = ++fetchRequestIdRef.current;
        setLoading(true);

        try {
            const params = {
                page,
                limit: 12,
            };

            if (isPriceRangeFiltered(nextFilters?.priceRange)) {
                params.minPrice = nextFilters.priceRange[0];
                params.maxPrice = nextFilters.priceRange[1];
            }

            if (nextFilters?.pricedes) {
                params.pricedes = nextFilters.pricedes;
            }

            if (nextFilters?.brand && nextFilters.brand !== 'all') {
                params.brand = nextFilters.brand;
            }

            if (nextFilters?.category) {
                params.category = nextFilters.category;
            }

            const res = await requestFilterProduct(params);
            if (requestId !== fetchRequestIdRef.current) {
                return;
            }

            if (res?.metadata?.products) {
                setDataProduct(res.metadata.products || []);
                setTotalProducts(res.metadata.total || 0);
            } else {
                const fallbackList = Array.isArray(res?.metadata) ? res.metadata : [];
                setDataProduct(fallbackList);
                setTotalProducts(fallbackList.length);
            }
        } catch (error) {
            if (requestId === fetchRequestIdRef.current) {
                console.error('Error filtering products:', error);
                setDataProduct([]);
                setTotalProducts(0);
            }
        } finally {
            if (requestId === fetchRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        let cancelled = false;

        const fetchCatalogMeta = async () => {
            try {
                const [brandsRes, categoriesRes] = await Promise.all([
                    requestGetBrands({ active: true }),
                    requestGetCategories(),
                ]);

                if (!cancelled) {
                    setBrands(Array.isArray(brandsRes?.metadata) ? brandsRes.metadata : []);
                    setCategories(
                        Array.isArray(categoriesRes?.metadata) ? categoriesRes.metadata : [],
                    );
                }
            } catch (error) {
                console.error('Error loading categories or brands:', error);
            } finally {
                if (!cancelled) {
                    setMetaLoaded(true);
                }
            }
        };

        fetchCatalogMeta();

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        setTempPriceRange(filters.priceRange);
    }, [filters.priceRange]);

    useEffect(() => {
        fetchProducts(filters, currentPage);
    }, [fetchProducts, filters, currentPage]);

    useEffect(() => {
        wrapperRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [filters.category]);

    const updateFilters = useCallback(
        (partialFilters) => {
            const nextFilters = {
                ...filters,
                ...partialFilters,
            };
            setSearchParams(buildSearchParams(nextFilters, 1));
        },
        [buildSearchParams, filters, setSearchParams],
    );

    const handlePageChange = (page) => {
        setSearchParams(buildSearchParams(filters, page));
        wrapperRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    const handleSelectCategoryStrip = (categoryId) => {
        if ((categoryId || undefined) === filters.category) {
            return;
        }
        updateFilters({
            category: categoryId || undefined,
            brand: 'all',
        });
    };

    const handleClearCategoryChip = () => {
        updateFilters({ category: undefined });
    };

    const handleSortChange = (value) => {
        updateFilters({ pricedes: value === 'default' ? undefined : value });
    };

    const handleBrandChange = (value) => {
        updateFilters({ brand: value });
    };

    const handleApplyPrice = (range) => {
        setTempPriceRange(range);
        updateFilters({ priceRange: range });
        setPricePopoverOpen(false);
    };

    const handlePricePopoverOpenChange = (open) => {
        setPricePopoverOpen(open);
        if (open) {
            setTempPriceRange(filters.priceRange);
        }
    };

    const handleResetFilter = () => {
        setTempPriceRange(DEFAULT_FILTERS.priceRange);
        setSearchParams({});
    };

    const handleToggleCompare = () => {
        if (checkSelectCompare) {
            setProductCompare([]);
        }
        setCheckSelectCompare((prev) => !prev);
    };

    const handleCompare = (itemId) => {
        setProductCompare((prev) => {
            if (prev.includes(itemId) || prev.length >= 2) {
                return prev;
            }
            return [...prev, itemId];
        });
    };

    useEffect(() => {
        if (productCompare.length === 2) {
            navigate(`/compare-product/${productCompare[0]}/${productCompare[1]}`);
        }
    }, [productCompare, navigate]);

    const isPriceFiltered = isPriceRangeFiltered(filters.priceRange);
    const hasCategoryFilter = Boolean(filters.category);
    const hasBrandFilter = Boolean(filters.brand && filters.brand !== 'all');
    const hasActiveFilters = hasCategoryFilter || hasBrandFilter || isPriceFiltered;

    const categoryDisplayName = selectedCategory?.name
        || (metaLoaded ? 'Danh mục đã chọn' : 'Đang tải...');

    const pricePopoverContent = (
        <div className={cx('price-popover')}>
            <div className={cx('price-presets')}>
                {PRICE_PRESETS.map((preset) => {
                    const isActive =
                        filters.priceRange[0] === preset.range[0] &&
                        filters.priceRange[1] === preset.range[1];
                    return (
                        <button
                            key={preset.label}
                            type="button"
                            className={cx('preset-btn', { active: isActive })}
                            onClick={() => handleApplyPrice(preset.range)}
                        >
                            {preset.label}
                        </button>
                    );
                })}
            </div>

            <div className={cx('price-slider-box')}>
                <p className={cx('slider-label')}>
                    Hoặc chọn mức giá phù hợp với bạn:
                </p>
                <div className={cx('slider-values')}>
                    <span>{tempPriceRange[0].toLocaleString('vi-VN')}đ</span>
                    <span>{tempPriceRange[1].toLocaleString('vi-VN')}đ</span>
                </div>
                <Slider
                    range
                    min={0}
                    max={100000000}
                    step={1000000}
                    value={tempPriceRange}
                    onChange={(value) => setTempPriceRange(value)}
                    tooltip={{
                        formatter: (value) => `${value.toLocaleString('vi-VN')}đ`,
                    }}
                />
                <div className={cx('popover-actions')}>
                    <button
                        type="button"
                        className={cx('btn-cancel')}
                        onClick={() => setPricePopoverOpen(false)}
                    >
                        Đóng
                    </button>
                    <button
                        type="button"
                        className={cx('btn-apply')}
                        onClick={() => handleApplyPrice(tempPriceRange)}
                    >
                        Xem kết quả
                    </button>
                </div>
            </div>
        </div>
    );

    return (
        <div className={cx('wrapper')} ref={wrapperRef}>
            <header>
                <Header />
            </header>

            <main className={cx('main')}>
                <div className={cx('inner')}>
                    {/* Breadcrumb */}
                    <nav className={cx('breadcrumb')} aria-label="Breadcrumb">
                        <Link to="/" className={cx('breadcrumb-link')}>
                            <HomeOutlined /> Trang chủ
                        </Link>
                        <span className={cx('separator')}>/</span>
                        {hasCategoryFilter ? (
                            <>
                                <Link to="/category" className={cx('breadcrumb-link')}>
                                    Danh mục sản phẩm
                                </Link>
                                <span className={cx('separator')}>/</span>
                                <span className={cx('current')}>{categoryDisplayName}</span>
                            </>
                        ) : (
                            <span className={cx('current')}>Tất cả sản phẩm</span>
                        )}
                    </nav>

                    {/* Thanh chọn danh mục & hãng */}
                    <section className={cx('strips-card')}>
                        {categories.length > 0 && (
                            <div className={cx('strip-row')}>
                                <span className={cx('strip-label')}>Danh mục:</span>
                                <div className={cx('category-strip')}>
                                    <button
                                        type="button"
                                        className={cx('brand-item', {
                                            active: !filters.category,
                                        })}
                                        onClick={() => handleSelectCategoryStrip(undefined)}
                                    >
                                        Tất cả
                                    </button>
                                    {categories.map((cat) => {
                                        const isActive =
                                            filters.category === cat._id ||
                                            filters.category === cat.slug;
                                        return (
                                            <button
                                                key={cat._id}
                                                type="button"
                                                className={cx('brand-item', { active: isActive })}
                                                onClick={() => handleSelectCategoryStrip(cat._id)}
                                            >
                                                {cat.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {(!hasCategoryFilter || visibleBrands.length > 0 || hasBrandFilter) && (
                            <div className={cx('strip-row')}>
                                <span className={cx('strip-label')}>Hãng:</span>
                                <div className={cx('brand-strip')}>
                                    <button
                                        type="button"
                                        className={cx('brand-item', {
                                            active: filters.brand === 'all',
                                        })}
                                        onClick={() => handleBrandChange('all')}
                                    >
                                        Tất cả
                                    </button>
                                    {visibleBrands.map((brand) => (
                                        <button
                                            key={brand._id || brand.name}
                                            type="button"
                                            className={cx('brand-item', {
                                                active:
                                                    normalizeKey(filters.brand) ===
                                                    normalizeKey(brand.name),
                                            })}
                                            onClick={() => handleBrandChange(brand.name)}
                                        >
                                            {brand.name}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </section>

                    {/* Khu vực Bộ lọc & Sắp xếp (Gộp 1 hàng) */}
                    <section className={cx('filter-section')}>
                        <div className={cx('filter-row')}>
                            <h3 className={cx('section-title')}>Bộ lọc & Sắp xếp</h3>
                            <div className={cx('toolbar-list')}>
                                <Popover
                                    content={pricePopoverContent}
                                    trigger="click"
                                    placement="bottomLeft"
                                    open={pricePopoverOpen}
                                    onOpenChange={handlePricePopoverOpenChange}
                                >
                                    <button
                                        type="button"
                                        className={cx('pill-btn', { active: isPriceFiltered })}
                                    >
                                        <FilterOutlined />
                                        <span>
                                            {isPriceFiltered
                                                ? `${formatMillionLabel(filters.priceRange[0])} - ${formatMillionLabel(filters.priceRange[1])}`
                                                : 'Khoảng giá'}
                                        </span>
                                    </button>
                                </Popover>

                                <span className={cx('toolbar-divider')} />

                                {SORT_OPTIONS.map((option) => {
                                    const currentSort = filters.pricedes || 'default';
                                    return (
                                        <button
                                            key={option.value}
                                            type="button"
                                            className={cx('pill-btn', {
                                                active: currentSort === option.value,
                                            })}
                                            onClick={() => handleSortChange(option.value)}
                                        >
                                            {option.icon}
                                            <span>{option.label}</span>
                                        </button>
                                    );
                                })}

                                <button
                                    type="button"
                                    className={cx('pill-btn', 'compare-btn', {
                                        active: checkSelectCompare,
                                    })}
                                    onClick={handleToggleCompare}
                                >
                                    <SwapOutlined />
                                    <span>
                                        {checkSelectCompare
                                            ? `Đang so sánh (${productCompare.length}/2) - Hủy`
                                            : 'So sánh sản phẩm'}
                                    </span>
                                </button>
                            </div>
                        </div>

                        {/* Hàng Đang lọc theo (Active Filters) */}
                        {hasActiveFilters && (
                            <div className={cx('active-filters')}>
                                <span className={cx('active-label')}>Đang lọc theo:</span>
                                {hasCategoryFilter && (
                                    <span className={cx('filter-chip')}>
                                        Danh mục: {categoryDisplayName}
                                        <CloseCircleOutlined onClick={handleClearCategoryChip} />
                                    </span>
                                )}
                                {hasBrandFilter && (
                                    <span className={cx('filter-chip')}>
                                        Hãng: {filters.brand}
                                        <CloseCircleOutlined
                                            onClick={() => handleBrandChange('all')}
                                        />
                                    </span>
                                )}
                                {isPriceFiltered && (
                                    <span className={cx('filter-chip')}>
                                        Giá: {filters.priceRange[0].toLocaleString('vi-VN')}đ -{' '}
                                        {filters.priceRange[1].toLocaleString('vi-VN')}đ
                                        <CloseCircleOutlined
                                            onClick={() =>
                                                handleApplyPrice(DEFAULT_FILTERS.priceRange)
                                            }
                                        />
                                    </span>
                                )}
                                <button
                                    type="button"
                                    className={cx('reset-all-btn')}
                                    onClick={handleResetFilter}
                                >
                                    Bỏ chọn tất cả
                                </button>
                            </div>
                        )}
                    </section>

                    {/* Danh sách sản phẩm */}
                    {loading && dataProduct.length === 0 ? (
                        <div className={cx('loading-state')}>
                            <Spin size="large" />
                        </div>
                    ) : dataProduct.length > 0 ? (
                        <Spin spinning={loading}>
                            <div className={cx('products-grid')}>
                                {dataProduct.map((item) => (
                                    <CardBody
                                        key={item._id}
                                        item={item}
                                        checkSelectCompare={checkSelectCompare}
                                        handleCompare={handleCompare}
                                    />
                                ))}
                            </div>
                        </Spin>
                    ) : (
                        <div className={cx('empty-state')}>
                            <Empty description="Không tìm thấy sản phẩm nào phù hợp với bộ lọc.">
                                <button
                                    type="button"
                                    className={cx('btn-apply')}
                                    onClick={handleResetFilter}
                                >
                                    Xem tất cả sản phẩm
                                </button>
                            </Empty>
                        </div>
                    )}

                    {/* Phân trang */}
                    {totalProducts > 0 && (
                        <div className={cx('pagination-wrapper')}>
                            <Pagination
                                current={currentPage}
                                pageSize={12}
                                total={totalProducts}
                                showTotal={(total) => `Tổng ${total} sản phẩm`}
                                onChange={handlePageChange}
                                showSizeChanger={false}
                            />
                        </div>
                    )}
                </div>
            </main>

            <footer>
                <Footer />
            </footer>
        </div>
    );
}

export default Category;
