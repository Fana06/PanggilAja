import { Component } from "react";
import { Button } from "./UI";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("ErrorBoundary menangkap kesalahan tampilan:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <section className="panel empty-state" role="alert" style={{ margin: "16px 0" }}>
        <h2>Halaman mengalami kendala tampilan</h2>
        <p>Terjadi kesalahan saat memuat bagian ini. Muat ulang halaman atau kembali ke beranda.</p>
        <div className="form-actions" style={{ justifyContent: "center" }}>
          <Button variant="secondary" onClick={() => this.setState({ hasError: false, error: null })}>Coba Lagi</Button>
          <Button onClick={() => window.location.assign("/")}>Muat Ulang</Button>
        </div>
      </section>
    );
  }
}
