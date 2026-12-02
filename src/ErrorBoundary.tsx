import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#F8F7F4] border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 text-slate-900">
            <h2 className="font-display text-lg font-bold text-rose-800">ไม่สามารถเชื่อมต่อข้อมูลได้</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              ระบบตรวจพบปัญหาในการเชื่อมต่อฐานข้อมูล กรุณาตรวจสอบการเข้าสู่ระบบหรือรีเฟรชหน้าจออีกครั้ง
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
              >
                ลองใหม่อีกครั้ง
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
