import classNames from 'classnames/bind';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheckCircle } from '@fortawesome/free-regular-svg-icons';
import styles from './CompareProduct.module.scss';

const cx = classNames.bind(styles);

const STORE_FEATURES = [
    'Giao hàng ngày mở bán tại Việt Nam 20/05/2025',
    'Sản phẩm chính hãng Việt Nam mới 100% nguyên seal',
    'Giá đã bao gồm VAT',
    'Bảo hành 12 tháng chính hãng',
    'Giảm giá 10% khi mua phụ kiện kèm theo',
];

const POLICY_ITEMS = [
    ' Dùng thử 10 ngày miễn phí đổi máy.',
    'Lỗi 1 Đổi 1 trong 30 ngày đầu.',
    'Giao hàng tận nhà toàn quốc',
    'Thanh toán khi nhận hàng (nội thành)',
    'Gọi 0936 096 900 để được tư vấn mua hàng (Miễn phí)',
];

function ProductSummary({ product }) {
    const thumbnailSrc = product?.thumbnail || product?.image || product?.images?.[0];
    const hasPrice = Number.isFinite(Number(product?.price));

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
                <p>{hasPrice ? `${Number(product.price).toLocaleString()} đ` : ''}</p>
                <ul>
                    <li>
                        <FontAwesomeIcon icon={faCheckCircle} />
                        <span>Hãng sản xuất: {product?.brand || 'Đang cập nhật'}</span>
                    </li>
                    {STORE_FEATURES.map((text) => (
                        <li key={text}>
                            <FontAwesomeIcon icon={faCheckCircle} />
                            <span>{text}</span>
                        </li>
                    ))}
                </ul>

                <ul>
                    {POLICY_ITEMS.map((text) => (
                        <li key={text}>
                            <FontAwesomeIcon icon={faCheckCircle} />
                            <p>{text}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

export default ProductSummary;
