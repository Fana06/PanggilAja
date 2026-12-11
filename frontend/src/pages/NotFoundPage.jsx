import { Link } from "react-router-dom";
export default function NotFoundPage() {
  return <div className="screen-center"><div className="not-found"><div className="not-found-code">404</div><h1>Halaman tidak ditemukan</h1><p>Alamat yang Anda buka tidak tersedia.</p><Link className="button button-primary" to="/">Kembali ke beranda</Link></div></div>;
}
