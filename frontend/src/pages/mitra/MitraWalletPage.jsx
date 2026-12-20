import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, Loading, MetricCard, PageHeading, StatusBadge, Table } from "../../components/UI";
import { formatPoints } from "../../utils/geography";

const transactionTypeLabels = { EARNING: "Pendapatan", WITHDRAWAL: "Pencairan", REFUND: "Pengembalian saldo", ADJUSTMENT: "Penyesuaian" };
const withdrawalStatusLabels = { PENDING: "Diproses", PAID: "Dibayar", REJECTED: "Ditolak", CANCELLED: "Dibatalkan" };

const tabs = {
  transactions: {
    label: "Riwayat Transaksi",
    path: "/dashboard/wallet/transactions",
    filters: [{ value: "", label: "Semua" }, { value: "EARNING", label: "Pendapatan" }, { value: "WITHDRAWAL", label: "Pencairan" }, { value: "REFUND", label: "Pengembalian" }]
  },
  withdrawals: {
    label: "Riwayat Pencairan",
    path: "/dashboard/wallet/withdrawals",
    filters: [{ value: "", label: "Semua" }, { value: "PENDING", label: "Diproses" }, { value: "PAID", label: "Dibayar" }, { value: "REJECTED", label: "Ditolak" }]
  }
};

function TransactionDetail({ row }) {
  if (row.booking) {
    return <div className="table-primary">
      <strong>{row.booking.serviceTitle || "Pesanan selesai"}</strong>
      <small>{[row.booking.code, row.booking.customerName, row.booking.scheduledAt && `Jadwal ${formatDate(row.booking.scheduledAt, true)}`].filter(Boolean).join(" · ")}</small>
      <small>{row.description}</small>
      {row.availableAt && new Date(row.availableAt) > new Date() && (
        <small className="wallet-hold-tag">Siap cair setelah {formatDate(row.availableAt, true)} (jeda 1×24 jam)</small>
      )}
    </div>;
  }
  if (row.withdrawal) {
    return <div className="table-primary">
      <strong>{row.description}</strong>
      <small>Status pengajuan: <StatusBadge status={row.withdrawal.status} context="withdrawal" label={withdrawalStatusLabels[row.withdrawal.status]} /></small>
    </div>;
  }
  return <div className="table-primary">
    <strong>{transactionTypeLabels[row.type] || row.type}</strong>
    <small>{row.description}</small>
  </div>;
}

function Amount({ value }) {
  const positive = value >= 0;
  return <strong className={`wallet-amount ${positive ? "in" : "out"}`}>{positive ? "+" : "−"}{formatCurrency(Math.abs(value))}</strong>;
}

export default function MitraWalletPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabs[searchParams.get("tab")] ? searchParams.get("tab") : "transactions";
  const filter = searchParams.get("type") || "";
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const [data, setData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const update = (changes) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === "" || value === null || value === undefined) next.delete(key);
      else next.set(key, String(value));
    }
    setSearchParams(next);
  };

  useEffect(() => {
    Promise.all([api("/dashboard/wallet/transactions"), api("/dashboard/wallet/withdrawals"), api("/dashboard/summary")])
      .then(([transactions, withdrawals, dash]) => {
        setOverview({ totals: transactions.totals, balance: transactions.balance, summary: withdrawals.summary });
        setSummary(dash.summary || null);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), ...(filter ? { type: filter } : {}) });
    api(`${tabs[tab].path}?${query}`)
      .then(setData)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, [tab, filter, page]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const transactionColumns = [
    { key: "createdAt", label: "Tanggal", render: (row) => formatDate(row.createdAt, true) },
    { key: "type", label: "Jenis", render: (row) => <span className={`wallet-type ${row.type.toLowerCase()}`}>{transactionTypeLabels[row.type] || row.type}</span> },
    { key: "detail", label: "Keterangan", render: (row) => <TransactionDetail row={row} /> },
    { key: "amount", label: "Jumlah", render: (row) => <Amount value={row.amount} /> }
  ];
  const withdrawalColumns = [
    { key: "code", label: "Kode & Tanggal", render: (row) => <div className="table-primary"><strong>{row.code || `#${row.id.slice(0, 8)}`}</strong><small>{formatDate(row.createdAt, true)}</small></div> },
    { key: "amount", label: "Nominal", render: (row) => <div className="table-primary"><strong>{formatCurrency(row.amount)}</strong><small>{row.transferFee > 0 ? `BI-FAST ${formatCurrency(row.transferFee)} · Diterima ${formatCurrency(row.netAmount ?? row.amount - row.transferFee)}` : "Gratis biaya transfer"}</small></div> },
    { key: "account", label: "Rekening tujuan", render: (row) => row.bankName ? <div className="table-primary"><strong>{row.bankName} · {row.accountNumber}</strong><small>a.n. {row.accountHolder}</small></div> : "-" },
    { key: "status", label: "Status", render: (row) => <div className="table-primary"><StatusBadge status={row.status} context="withdrawal" label={withdrawalStatusLabels[row.status]} />{row.status === "REJECTED" && row.rejectionReason && <small>Alasan: {row.rejectionReason}</small>}</div> },
    { key: "processedAt", label: "Diproses", render: (row) => row.processedAt ? formatDate(row.processedAt, true) : "-" }
  ];

  return <>
    <PageHeading
      eyebrow="KEUANGAN MITRA"
      title="Saldo & Transaksi"
      description="Semua pendapatan, pencairan, dan pengembalian saldo Anda."
      action={<Link className="button button-primary" to="/mitra">Ajukan Pencairan</Link>}
    />
    {error && <Alert type="error" onClose={() => setError("")}>{error}</Alert>}
    <div className="metrics-grid">
      <MetricCard label="Saldo siap cair" value={formatCurrency(summary?.walletBalance ?? overview?.balance ?? 0)} note={`${formatPoints(summary?.walletBalance ?? overview?.balance ?? 0)} · Dapat ditarik`} icon="activity" />
      <MetricCard label="Saldo tertahan" value={formatCurrency(summary?.heldBalance ?? 0)} note={`Jeda 1×24 jam (${formatCurrency(summary?.heldBySettlement ?? 0)}) & klaim`} icon="clock" accent="amber" />
      <MetricCard label="Total pendapatan" value={formatCurrency(overview?.totals.EARNING ?? 0)} note="70% jasa + 100% ongkos" icon="check" accent="blue" />
      <MetricCard label="Kuota transfer gratis" value={`${summary?.freeTransfersRemaining ?? 8}/${summary?.freeTransfersLimit ?? 8}`} note="Bulan ini · BI-FAST Rp2.500 setelah habis" icon="briefcase" accent="violet" />
    </div>
    <section className="panel wallet-history">
      <div className="filter-tabs" role="tablist" aria-label="Jenis riwayat">
        {Object.entries(tabs).map(([key, item]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => update({ tab: key, type: "", page: "" })}>{item.label}</button>)}
      </div>
      <div className="filter-tabs compact" aria-label="Filter">
        {tabs[tab].filters.map((item) => <button key={item.value || "all"} type="button" className={filter === item.value ? "active" : ""} onClick={() => update({ type: item.value, page: "" })}>{item.label}</button>)}
      </div>
      {loading ? <Loading /> : <>
        <Table
          columns={tab === "transactions" ? transactionColumns : withdrawalColumns}
          rows={tab === "transactions" ? data?.transactions : data?.withdrawals}
          empty={tab === "transactions" ? "Belum ada transaksi saldo." : "Belum ada pengajuan pencairan."}
        />
        {data?.total > 0 && <div className="wallet-pagination">
          <span>Menampilkan {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} dari {data.total}</span>
          <div>
            <button type="button" className="button button-secondary button-small" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>Sebelumnya</button>
            <span>Halaman {page} dari {totalPages}</span>
            <button type="button" className="button button-secondary button-small" disabled={page >= totalPages} onClick={() => update({ page: page + 1 })}>Berikutnya</button>
          </div>
        </div>}
      </>}
    </section>
  </>;
}
