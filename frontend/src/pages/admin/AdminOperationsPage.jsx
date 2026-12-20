import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, Button, Loading, PageHeading, StatusBadge, Table, useFeedback } from "../../components/UI";

const protectionTypeLabels = { CONTRIBUTION: "Kontribusi", COMPENSATION: "Kompensasi", ADJUSTMENT: "Penyesuaian" };

export default function AdminOperationsPage() {
  const [tab, setTab] = useState("payments");
  const [items, setItems] = useState([]);
  const [protectionData, setProtectionData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [reason, setReason] = useState({});
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async (activeTab = tab) => {
    setLoading(true); clearFeedback();
    try {
      if (activeTab === "protection") {
        const result = await api("/admin/protection-fund");
        setProtectionData(result);
        setItems([]);
      } else {
        const result = await api(activeTab === "payments" ? "/admin/payments" : activeTab === "claims" ? "/admin/claims" : "/admin/withdrawals");
        setItems(activeTab === "payments" ? result.payments || [] : activeTab === "claims" ? result.claims || [] : result.withdrawals || []);
      }
    } catch (err) { error(err.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(tab); }, [tab]);

  const decide = async (id, decision) => {
    if (decision === "REJECT" && (reason[id] || "").trim().length < 5) {
      error(tab === "payments" ? "Alasan penolakan bukti pembayaran minimal 5 karakter." : "Alasan penolakan pencairan minimal 5 karakter.");
      return;
    }
    if (tab === "claims" && (reason[id] || "").trim().length < 5) {
      error("Catatan keputusan klaim minimal 5 karakter.");
      return;
    }
    setBusyId(id); clearFeedback();
    try {
      const path = tab === "payments"
        ? `/admin/payments/${id}/decision`
        : tab === "claims"
          ? `/admin/claims/${id}/decision`
          : `/admin/withdrawals/${id}/decision`;
      const body = tab === "claims"
        ? { decision, resolution: (reason[id] || "").trim() }
        : { decision, reason: reason[id] };
      const result = await api(path, { method: "PATCH", body });
      success(result.message);
      await load(tab);
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };

  return <>
    <PageHeading eyebrow="OPERASIONAL ADMIN" title="Pembayaran, Klaim & Dana Proteksi" description="Verifikasi bukti manual, kelola klaim, pantau Dana Proteksi, dan proses pencairan Mitra." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs" role="tablist">
      <button type="button" className={tab === "payments" ? "active" : ""} onClick={() => setTab("payments")}>Pembayaran</button>
      <button type="button" className={tab === "claims" ? "active" : ""} onClick={() => setTab("claims")}>Klaim</button>
      <button type="button" className={tab === "withdrawals" ? "active" : ""} onClick={() => setTab("withdrawals")}>Saldo & Pencairan</button>
      <button type="button" className={tab === "protection" ? "active" : ""} onClick={() => setTab("protection")}>Dana Proteksi</button>
    </div>

    {loading ? <Loading /> : tab === "protection" ? (
      <div className="form-stack">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Kebijakan & Saldo Dana Proteksi</h2>
              <p>{protectionData?.policy?.notes || "Pencatatan Dana Proteksi terkait booking dan klaim."}</p>
            </div>
            <StatusBadge
              status={protectionData?.policy?.isEnabled ? "ACTIVE" : "PENDING"}
              label={protectionData?.policy?.isEnabled ? "Aktif" : "Menunggu Kebijakan Bisnis"}
            />
          </div>
          <div className="service-card-summary">
            <span>Akumulasi saldo: <strong>{formatCurrency(protectionData?.balance || 0)}</strong></span>
            <span>Kontribusi: <strong>{formatCurrency(protectionData?.totals?.CONTRIBUTION || 0)}</strong></span>
            <span>Kompensasi: <strong>{formatCurrency(Math.abs(protectionData?.totals?.COMPENSATION || 0))}</strong></span>
            <span>Tarif kontribusi: <strong>{((protectionData?.policy?.contributionRate || 0) * 100).toFixed(2)}%</strong></span>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><h2>Riwayat Transaksi Dana Proteksi</h2><p>Jejak mutasi dana terkait booking dan klaim.</p></div></div>
          <Table
            columns={[
              { key: "createdAt", label: "Tanggal", render: (row) => formatDate(row.createdAt, true) },
              { key: "type", label: "Jenis", render: (row) => protectionTypeLabels[row.type] || row.type },
              { key: "ref", label: "Referensi", render: (row) => row.claim?.code || (row.booking ? `#${row.booking.id.slice(0, 8).toUpperCase()}` : "-") },
              { key: "desc", label: "Keterangan", render: (row) => row.description },
              { key: "amount", label: "Nominal", render: (row) => <strong>{formatCurrency(row.amount)}</strong> }
            ]}
            rows={protectionData?.ledger || []}
            empty="Belum ada transaksi Dana Proteksi. Pengumpulan dana dinonaktifkan hingga kebijakan persentase dan batas kompensasi ditetapkan pemilik produk."
          />
        </section>
      </div>
    ) : items.length === 0 ? <div className="panel"><div className="empty-state"><h3>Tidak ada data</h3><p>Belum ada item pada kategori ini.</p></div></div> : <div className="booking-list">
      {items.map((item) => <article className="panel booking-card" key={item.id}>
        <div className="booking-main">
          {tab === "payments" && <>
            <div className="booking-card-heading"><div><h2>{item.booking?.service?.title || "Pesanan"}</h2><p>{item.booking?.customer?.name}</p></div><StatusBadge status={item.status} /></div>
            <div className="booking-detail-grid"><div><small>Dibuat</small><strong>{formatDate(item.createdAt, true)}</strong></div><div><small>File</small><strong>{item.originalName}</strong></div></div>
            {item.status === "REJECTED" && item.rejectionReason && <p>Alasan penolakan: {item.rejectionReason}</p>}
            {item.status === "PENDING" && <><label className="field-label">Alasan penolakan <span className="field-optional">(wajib jika ditolak)</span><textarea rows={2} value={reason[item.bookingId] || ""} onChange={(event) => setReason((current) => ({ ...current, [item.bookingId]: event.target.value }))} /></label><div className="booking-actions"><a className="button button-secondary" href={item.url} target="_blank" rel="noreferrer">Lihat Bukti</a><Button onClick={() => decide(item.bookingId, "VERIFY")} loading={busyId === item.bookingId}>Verifikasi</Button><Button variant="danger-outline" onClick={() => decide(item.bookingId, "REJECT")} disabled={busyId === item.bookingId}>Tolak</Button></div></>}
          </>}
          {tab === "claims" && <>
            <div className="booking-card-heading"><div><h2>{item.code}</h2><p>{item.type} · {item.customer?.name} · {item.booking?.service?.title || "Pesanan"}</p></div><StatusBadge status={item.status} /></div>
            <p>{item.description}</p>
            {item.resolution && <div className="booking-note"><small>Catatan keputusan / banding</small><p>{item.resolution}</p></div>}
            {["OPEN", "APPEAL"].includes(item.status) && <>
              <label className="field-label">Hasil keputusan <span className="field-optional">(minimal 5 karakter)</span><textarea rows={3} value={reason[item.id] || ""} onChange={(event) => setReason((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Tuliskan hasil pemeriksaan dan tindak lanjut klaim..." /></label>
              <div className="booking-actions">
                <Button onClick={() => decide(item.id, "RESOLVE")} loading={busyId === item.id}>Selesaikan Klaim</Button>
                {item.status === "OPEN" && <Button variant="secondary" onClick={() => decide(item.id, "APPEAL")} disabled={busyId === item.id}>Tandai Banding</Button>}
                <Button variant="danger-outline" onClick={() => decide(item.id, "CANCEL")} disabled={busyId === item.id}>Batalkan Klaim</Button>
              </div>
            </>}
          </>}
          {tab === "withdrawals" && <>
            <div className="booking-card-heading"><div><h2>{item.mitra?.mitraProfile?.businessName || item.mitra?.name}</h2><p>{item.mitra?.email}</p></div><StatusBadge status={item.status} label={{ PENDING: "Menunggu transfer", PAID: "Dibayar" }[item.status]} /></div>
            {(() => {
              const account = item.bankName ? item : item.mitra?.payoutAccount;
              return <div className="booking-detail-grid">
                <div><small>Jumlah</small><strong>{formatCurrency(item.amount)}</strong></div>
                <div><small>Diajukan</small><strong>{formatDate(item.createdAt, true)}</strong></div>
                <div><small>Bank / e-wallet</small><strong>{account?.bankName || "Belum diisi Mitra"}</strong></div>
                <div><small>No. rekening</small><strong>{account?.accountNumber || "-"}</strong></div>
                <div><small>Atas nama</small><strong>{account?.accountHolder || "-"}</strong></div>
                {item.processedAt && <div><small>Diproses</small><strong>{formatDate(item.processedAt, true)}</strong></div>}
              </div>;
            })()}
            {item.status === "REJECTED" && item.rejectionReason && <p>Alasan penolakan: {item.rejectionReason}</p>}
            {item.status === "PENDING" && <><label className="field-label">Alasan penolakan <span className="field-optional">(wajib jika ditolak)</span><textarea rows={2} value={reason[item.id] || ""} onChange={(event) => setReason((current) => ({ ...current, [item.id]: event.target.value }))} /></label><div className="booking-actions"><Button onClick={() => decide(item.id, "PAID")} loading={busyId === item.id} disabled={!(item.bankName || item.mitra?.payoutAccount)}>Tandai Dibayar</Button><Button variant="danger-outline" onClick={() => decide(item.id, "REJECT")} disabled={busyId === item.id}>Tolak</Button></div></>}
          </>}
        </div>
      </article>)}
    </div>}
  </>;
}
