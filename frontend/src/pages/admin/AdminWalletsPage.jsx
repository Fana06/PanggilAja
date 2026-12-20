import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, Button, EmptyState, Loading, MetricCard, PageHeading, StatusBadge, Table, useFeedback } from "../../components/UI";

const transactionTypeLabels = { EARNING: "Pendapatan", WITHDRAWAL: "Pencairan", REFUND: "Pengembalian saldo", ADJUSTMENT: "Penyesuaian" };
const withdrawalStatusLabels = { PENDING: "Menunggu transfer", PAID: "Dibayar", REJECTED: "Ditolak", CANCELLED: "Dibatalkan" };

export default function AdminWalletsPage() {
  const [q, setQ] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ wallets: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);

  const [selectedMitraId, setSelectedMitraId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState("transactions");
  const [typeFilter, setTypeFilter] = useState("");
  const [detailPage, setDetailPage] = useState(1);

  const { feedback, error, clearFeedback } = useFeedback();

  useEffect(() => {
    setLoading(true);
    clearFeedback();
    const query = new URLSearchParams({ page: String(page), ...(searchTerm ? { q: searchTerm } : {}) });
    api(`/admin/wallets?${query}`)
      .then(setData)
      .catch((err) => error(err.message))
      .finally(() => setLoading(false));
  }, [page, searchTerm]);

  useEffect(() => {
    if (!selectedMitraId) return;
    setDetailLoading(true);
    const query = new URLSearchParams({
      ...(detailTab === "transactions" ? { page: String(detailPage), ...(typeFilter ? { type: typeFilter } : {}) } : { withdrawalPage: String(detailPage), ...(typeFilter ? { withdrawalStatus: typeFilter } : {}) })
    });
    api(`/admin/wallets/${selectedMitraId}?${query}`)
      .then(setDetail)
      .catch((err) => error(err.message))
      .finally(() => setDetailLoading(false));
  }, [selectedMitraId, detailTab, detailPage, typeFilter]);

  const totalPages = Math.max(1, Math.ceil((data.total || 0) / (data.pageSize || 20)));
  const totalAvailable = data.wallets.reduce((sum, w) => sum + (w.availableBalance || 0), 0);
  const totalReserved = data.wallets.reduce((sum, w) => sum + (w.reservedBalance || 0), 0);
  const totalEarnings = data.wallets.reduce((sum, w) => sum + (w.totalEarnings || 0), 0);

  return <>
    <PageHeading
      eyebrow="KEUANGAN MITRA"
      title="Monitoring Wallet Mitra"
      description="Pantau saldo tersedia, saldo tertahan, total pendapatan, riwayat ledger, dan pencairan tiap Mitra secara read-only."
    />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

    <div className="metrics-grid">
      <MetricCard label="Mitra terdaftar" value={data.total} note="Total akun Mitra" icon="users" />
      <MetricCard label="Saldo tersedia (halaman)" value={formatCurrency(totalAvailable)} note="Siap dicairkan" icon="wallet" />
      <MetricCard label="Saldo tertahan (halaman)" value={formatCurrency(totalReserved)} note="Menunggu pencairan" icon="clock" accent="amber" />
      <MetricCard label="Total pendapatan (halaman)" value={formatCurrency(totalEarnings)} note="Akumulasi ledger EARNING" icon="activity" accent="blue" />
    </div>

    <section className="panel">
      <form className="toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearchTerm(q.trim()); }}>
        <input
          type="search"
          placeholder="Cari nama Mitra, nama usaha, atau email..."
          value={q}
          onChange={(event) => setQ(event.target.value)}
          maxLength={100}
        />
        <Button type="submit" variant="secondary">Cari</Button>
        {searchTerm && <Button variant="ghost" onClick={() => { setQ(""); setSearchTerm(""); setPage(1); }}>Reset</Button>}
      </form>

      {loading ? <Loading /> : data.wallets.length === 0 ? (
        <EmptyState icon="wallet" title="Tidak ada data wallet" description="Belum ada Mitra yang cocok dengan filter pencarian." />
      ) : (
        <>
          <Table
            columns={[
              {
                key: "mitra",
                label: "Mitra",
                render: (row) => (
                  <div className="table-primary">
                    <strong>{row.businessName}</strong>
                    <small>{row.name} · {row.email}</small>
                  </div>
                )
              },
              { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
              { key: "available", label: "Saldo tersedia", render: (row) => <strong>{formatCurrency(row.availableBalance)}</strong> },
              { key: "reserved", label: "Saldo tertahan", render: (row) => formatCurrency(row.reservedBalance) },
              { key: "earnings", label: "Total pendapatan", render: (row) => formatCurrency(row.totalEarnings) },
              { key: "withdrawn", label: "Total dicairkan", render: (row) => formatCurrency(row.totalWithdrawn) },
              {
                key: "payout",
                label: "Rekening",
                render: (row) => row.payoutAccount
                  ? <span>{row.payoutAccount.bankName} · {row.payoutAccount.accountNumber}</span>
                  : <span className="muted-link">Belum diisi</span>
              },
              {
                key: "actions",
                label: "Detail",
                render: (row) => (
                  <Button
                    size="small"
                    variant={selectedMitraId === row.mitraId ? "primary" : "secondary"}
                    onClick={() => { setSelectedMitraId(row.mitraId); setDetailTab("transactions"); setTypeFilter(""); setDetailPage(1); }}
                  >
                    Lihat Ledger
                  </Button>
                )
              }
            ]}
            rows={data.wallets}
            empty="Tidak ada wallet Mitra."
          />
          {totalPages > 1 && (
            <div className="wallet-pagination">
              <Button variant="secondary" size="small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
              <span>Halaman {page} dari {totalPages}</span>
              <Button variant="secondary" size="small" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
            </div>
          )}
        </>
      )}
    </section>

    {selectedMitraId && (
      <section className="panel" aria-live="polite" style={{ marginTop: 16 }}>
        <div className="panel-heading">
          <div>
            <h2>Detail Wallet: {detail?.mitra?.businessName || "Memuat..."}</h2>
            {detail?.mitra && <p>{detail.mitra.name} · {detail.mitra.email}</p>}
          </div>
          <Button variant="ghost" size="small" onClick={() => { setSelectedMitraId(null); setDetail(null); }}>Tutup</Button>
        </div>

        {detailLoading && !detail ? <Loading /> : detail && (
          <>
            <div className="service-card-summary" style={{ marginBottom: 14 }}>
              <span>Saldo tersedia: <strong>{formatCurrency(detail.summary.availableBalance)}</strong></span>
              <span>Saldo tertahan: <strong>{formatCurrency(detail.summary.reservedBalance)}</strong></span>
              <span>Total pendapatan: <strong>{formatCurrency(detail.summary.totalEarnings)}</strong></span>
              <span>Total dicairkan: <strong>{formatCurrency(detail.summary.totalWithdrawn)}</strong></span>
            </div>

            <div className="filter-tabs" role="tablist">
              <button type="button" className={detailTab === "transactions" ? "active" : ""} onClick={() => { setDetailTab("transactions"); setTypeFilter(""); setDetailPage(1); }}>Riwayat Ledger</button>
              <button type="button" className={detailTab === "withdrawals" ? "active" : ""} onClick={() => { setDetailTab("withdrawals"); setTypeFilter(""); setDetailPage(1); }}>Riwayat Pencairan</button>
            </div>

            <div className="filter-tabs compact">
              {(detailTab === "transactions"
                ? [{ v: "", l: "Semua" }, { v: "EARNING", l: "Pendapatan" }, { v: "WITHDRAWAL", l: "Pencairan" }, { v: "REFUND", l: "Pengembalian" }]
                : [{ v: "", l: "Semua" }, { v: "PENDING", l: "Menunggu" }, { v: "PAID", l: "Dibayar" }, { v: "REJECTED", l: "Ditolak" }]
              ).map((item) => (
                <button key={item.v || "all"} type="button" className={typeFilter === item.v ? "active" : ""} onClick={() => { setTypeFilter(item.v); setDetailPage(1); }}>
                  {item.l}
                </button>
              ))}
            </div>

            {detailLoading ? <Loading /> : detailTab === "transactions" ? (
              <Table
                columns={[
                  { key: "createdAt", label: "Waktu", render: (row) => formatDate(row.createdAt, true) },
                  { key: "type", label: "Jenis", render: (row) => transactionTypeLabels[row.type] || row.type },
                  { key: "desc", label: "Keterangan", render: (row) => row.description },
                  { key: "amount", label: "Jumlah", render: (row) => <strong>{row.amount >= 0 ? "+" : "−"}{formatCurrency(Math.abs(row.amount))}</strong> }
                ]}
                rows={detail.transactions || []}
                empty="Belum ada transaksi ledger."
              />
            ) : (
              <Table
                columns={[
                  { key: "createdAt", label: "Diajukan", render: (row) => formatDate(row.createdAt, true) },
                  { key: "amount", label: "Jumlah", render: (row) => <strong>{formatCurrency(row.amount)}</strong> },
                  { key: "account", label: "Rekening", render: (row) => row.bankName ? `${row.bankName} · ${row.accountNumber} (${row.accountHolder})` : "-" },
                  { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} label={withdrawalStatusLabels[row.status]} /> }
                ]}
                rows={detail.withdrawals || []}
                empty="Belum ada pengajuan pencairan."
              />
            )}

            {(() => {
              const totalItems = detailTab === "transactions" ? detail.transactionsTotal : detail.withdrawalsTotal;
              const maxPages = Math.max(1, Math.ceil((totalItems || 0) / (detail.pageSize || 20)));
              if (maxPages <= 1) return null;
              return (
                <div className="wallet-pagination">
                  <Button variant="secondary" size="small" disabled={detailPage <= 1} onClick={() => setDetailPage((p) => p - 1)}>Sebelumnya</Button>
                  <span>Halaman {detailPage} dari {maxPages}</span>
                  <Button variant="secondary" size="small" disabled={detailPage >= maxPages} onClick={() => setDetailPage((p) => p + 1)}>Berikutnya</Button>
                </div>
              );
            })()}
          </>
        )}
      </section>
    )}
  </>;
}
