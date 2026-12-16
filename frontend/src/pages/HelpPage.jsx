import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icons";
import { PageHeading } from "../components/UI";
import { useAuth } from "../context/AuthContext";

const helpByRole = {
  ADMIN: [
    { question: "Bagaimana memverifikasi pendaftaran mitra?", answer: <>Buka <Link to="/admin/mitras">Verifikasi Mitra</Link>, periksa informasi usaha, lalu setujui atau tolak pendaftaran dengan alasan yang jelas.</> },
    { question: "Di mana saya mengelola akun pengguna?", answer: <>Gunakan halaman <Link to="/admin/users">Pengguna</Link> untuk meninjau akun dan mengubah status aktif sesuai kebijakan platform.</> },
    { question: "Bagaimana memantau pemesanan?", answer: <>Halaman <Link to="/admin/bookings">Semua Pesanan</Link> menampilkan status pemesanan yang tercatat di platform.</> }
  ],
  MITRA: [
    { question: "Bagaimana layanan dan tarif ditentukan?", answer: <>Layanan dan tarif dikelola Admin melalui <strong>Layanan &amp; Tarif</strong>. Mitra menerima pesanan yang ditugaskan dan tidak mengelola katalog layanan.</> },
    { question: "Di mana saya menanggapi pesanan?", answer: <>Buka <Link to="/mitra/bookings">Pesanan Masuk</Link> untuk melihat penawaran yang cocok dengan area dan jadwal Anda, lalu terima atau tolak. Pekerjaan dapat dimulai setelah pembayaran diverifikasi Admin.</> },
    { question: "Bagaimana memperbarui detail usaha?", answer: <>Kelola nama, kontak, dan area layanan di halaman <Link to="/profile">Profil</Link>.</> }
  ],
  CUSTOMER: [
    { question: "Bagaimana memilih layanan?", answer: <>Pilih layanan yang tersedia langsung dari <Link to="/customer">Beranda</Link>, lalu lengkapi formulir pemesanan.</> },
    { question: "Di mana saya melihat status pesanan?", answer: <>Buka <Link to="/customer/bookings">Pesanan Saya</Link>. Aksi yang tersedia menyesuaikan status masing-masing pesanan.</> },
    { question: "Bagaimana memperbarui informasi kontak?", answer: <>Buka halaman <Link to="/profile">Profil</Link> dan simpan perubahan informasi Anda.</> }
  ]
};

const commonHelp = [
  { question: "Bagaimana saya mengamankan akun?", answer: <>Jangan bagikan kata sandi Anda. Pilih Keluar setelah menggunakan perangkat bersama; sesi server akan diakhiri melalui tombol tersebut.</> },
  { question: "Apa yang dilakukan notifikasi?", answer: <>Notifikasi memberi tahu Anda tentang aktivitas akun dan pesanan. Notifikasi dapat ditandai telah dibaca dari tombol lonceng di bagian atas.</> }
];

export default function HelpPage() {
  const { user } = useAuth();
  const [openQuestion, setOpenQuestion] = useState(null);
  const questions = [...(helpByRole[user?.role || "CUSTOMER"] || []), ...commonHelp];

  return (
    <>
      <PageHeading
        eyebrow="PUSAT BANTUAN"
        title="Bantuan"
        description="Panduan singkat untuk fitur PanggilAja sesuai peran akun Anda."
      />
      <section className="help-page-intro">
        <span><Icon name="help" size={23} /></span>
        <div><strong>Butuh panduan?</strong><p>Pilih pertanyaan di bawah untuk melihat langkah yang relevan.</p></div>
      </section>
      <section className="help-faq-list" aria-label="Pertanyaan umum">
        {questions.map((item, index) => {
          const isOpen = openQuestion === index;
          const answerId = `help-answer-${index}`;
          return (
            <article className={`panel help-faq ${isOpen ? "open" : ""}`} key={item.question}>
              <button
                type="button"
                className="help-question"
                onClick={() => setOpenQuestion(isOpen ? null : index)}
                aria-expanded={isOpen}
                aria-controls={answerId}
              >
                <span>{item.question}</span><span className="help-toggle" aria-hidden="true">{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && <div className="help-answer" id={answerId}>{item.answer}</div>}
            </article>
          );
        })}
      </section>
      <section className="help-contact">
        <div><strong>{user ? "Pastikan informasi akun Anda terbaru" : "Butuh bantuan dengan akun?"}</strong><p>{user ? "Kontak dan detail profil membantu menjaga pengalaman penggunaan tetap akurat." : "Masuk untuk melihat bantuan sesuai peran dan mengelola informasi akun."}</p></div>
        <Link className="button button-secondary" to={user ? "/profile" : "/login"}>{user ? "Buka Profil" : "Masuk"} <Icon name="arrowRight" size={16} /></Link>
      </section>
    </>
  );
}
