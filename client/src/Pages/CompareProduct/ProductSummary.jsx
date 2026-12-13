import classNames from 'classnames/bind';
import styles from './CompareProduct.module.scss';

const cx = classNames.bind(styles);

function ProductSummary({ product }) {
    const thumbnailSrc = product?.thumbnail || product?.image || product?.images?.[0];
    const originalPrice = Number(product?.price);
    const priceDiscount = Number(product?.priceDiscount);

    const hasOriginalPrice = Number.isFinite(originalPrice) && originalPrice >= 0;
    const hasDiscount =
        Number.isFinite(priceDiscount) &&
        priceDiscount > 0 &&
        (!hasOriginalPrice || priceDiscount < originalPrice);

    const finalPrice = hasDiscount ? priceDiscount : originalPrice;
    const hasFinalPrice = Number.isFinite(finalPrice);

    const rawDiscountPercent = Number(product?.discount);
    const discountPercent =
        hasDiscount && Number.isFinite(rawDiscountPercent) && rawDiscountPercent > 0
            ? Math.round(rawDiscountPercent)
            : hasDiscount && hasOriginalPrice && originalPrice > 0
              ? Math.round(((originalPrice - priceDiscount) / originalPrice) * 100)
              : 0;

    return (
        <div>
            <div className={cx('product-info')}>
                <h1>{product?.name}</h1>
                <div className={cx('product-thumbnail-wrapper')}>
                    <img
                        src={thumbnailSrc}
                        alt={product?.name || ''}
                        className={cx('product-thumbnail')}
                    />
                </div>
                {hasFinalPrice && (
                    <div className={cx('product-price-box')}>
                        <span className={cx('product-price-final')}>
                            {finalPrice.toLocaleString('vi-VN')} đ
                        </span>
                        {hasDiscount && hasOriginalPrice && (
                            <div className={cx('product-price-meta')}>
                                <span className={cx('product-price-old')}>
                                    {originalPrice.toLocaleString('vi-VN')} đ
                                </span>
                                {discountPercent > 0 && (
                                    <span className={cx('product-discount-badge')}>
                                        -{discountPercent}%
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default ProductSummary;
