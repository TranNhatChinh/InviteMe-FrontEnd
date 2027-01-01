import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, ChevronRight, Info, Lightbulb } from "lucide-react";

export const metadata: Metadata = {
  title: "Quản lý nhóm khách mời & khách lẻ — Hướng dẫn InviteMe",
  description:
    "Hướng dẫn cách nhóm các thành viên trong cùng hộ gia đình (Household/Party) dùng chung 1 link RSVP, gửi thiệp và đọc đúng thống kê trên InviteMe.",
};

const TOC = [
  { id: "nhom-la-gi", label: "Nhóm khách mời mang lại gì?" },
  { id: "khach-le-tu-dong", label: "Khách lẻ & nhóm tự động" },
  { id: "tao-va-sua", label: "Cách tạo, thêm & chỉnh sửa nhóm" },
  { id: "thong-ke", label: "Cách đọc số liệu: Nhóm · Khách · Lượt gửi" },
  { id: "meo-phan-loai", label: "Đừng nhầm Nhóm với Mối quan hệ" },
  { id: "faq", label: "Câu hỏi thường gặp" },
];

const FAQS = [
  {
    q: "Mỗi thành viên trong nhóm có cần email/SĐT riêng không?",
    a: "Không bắt buộc. Bạn chỉ cần điền liên hệ cho 1 thành viên trong nhóm (hoặc đánh dấu đã trao 1 thiệp giấy) là cả nhóm đã được tính là Đã gửi và có thể trả lời thay nhau qua cùng 1 link.",
  },
  {
    q: "Nếu trong gia đình 3 người chỉ có 2 người đi được thì sao?",
    a: "Khi mở link RSVP, thành viên trong nhóm chọn Tham dự cho 2 người đi được, Không thể dự cho người bận, và ghi chú ăn chay/dị ứng riêng cho đúng từng người tham dự.",
  },
  {
    q: "Tại sao gửi thêm 1 email cho người thứ 2 trong nhóm mà số 67/67 nhóm không tăng thành 68/67?",
    a: "Vì “Lời mời đã gửi (theo nhóm)” chỉ trả lời câu hỏi còn nhóm nào bị sót hay không. Khi bạn gửi thêm cho người thứ 2 trong cùng nhóm, chỉ số “lượt gửi” bên dưới sẽ tăng ngay mà không làm sai tỉ lệ 100%.",
  },
  {
    q: "Nhóm bạn đại học 6 người có nên gom chung vào 1 nhóm (Party) không?",
    a: "Không nên. Hãy để mỗi bạn là 1 khách lẻ (để trống Mã nhóm) và gắn chung Mối quan hệ = “Bạn bè” để dễ lọc và xếp ngồi chung bàn.",
  },
];

const RELATED = [
  { title: "Import Excel bằng Mã nhóm (mỗi dòng một người)", status: "Sắp có" },
  { title: "Quy tắc +1: duyệt tay vs tự duyệt theo ngưỡng", status: "Sắp có" },
  { title: "Gửi thiệp Online, thiệp giấy & in mã QR", status: "Sắp có" },
];

export default function DocsPage() {
  return (
    <div
      className="docs-bvp min-h-screen bg-background text-foreground"
      style={{
        fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      }}
    >
      <style>{`
        .docs-bvp *:not(code):not(.font-mono) {
          font-family: 'Be Vietnam Pro', system-ui, -apple-system, sans-serif !important;
        }
      `}</style>
      <div className="mx-auto w-full max-w-[1160px] px-4 py-8 sm:px-6 sm:py-12">
        {/* Breadcrumb matching Intercom/WedSites style */}
        <nav
          aria-label="Đường dẫn"
          className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
        >
          <Link href="/" className="hover:text-foreground">
            InviteMe
          </Link>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <span>Hướng dẫn</span>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <span className="font-medium text-foreground">Quản lý khách mời</span>
        </nav>

        {/* Two-column WedSites-style layout: Main Article + Sticky Right TOC */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_240px]">
          <article className="min-w-0 space-y-10">
            {/* Article Title */}
            <header className="space-y-3 border-b border-border pb-6">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <BookOpen className="size-3.5" aria-hidden="true" />
                <span>Hướng dẫn sử dụng</span>
              </div>
              <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
                Quản lý nhóm khách mời (Household / Party) &amp; khách lẻ
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Trong InviteMe, <strong>nhóm khách mời</strong> dùng để gom các thành viên sống
                chung nhà hoặc đi cùng nhau (ví dụ: vợ chồng, bố mẹ và con cái) vào chung{" "}
                <strong>một lời mời duy nhất</strong> — giúp gửi thiệp gọn hơn và trả lời RSVP thay
                nhau dễ dàng.
              </p>
              <p className="text-xs text-muted-foreground">Cập nhật lần cuối: 30/12/2026</p>
            </header>

            {/* Section 1 */}
            <section id="nhom-la-gi" className="scroll-mt-8 space-y-3">
              <h2 className="font-serif text-2xl font-semibold">Nhóm khách mời mang lại gì?</h2>
              <ul className="space-y-2.5 text-sm leading-relaxed text-foreground/90">
                <li>
                  • <strong>Dùng chung 1 link RSVP:</strong> Bất kỳ ai trong nhóm mở link đều có thể
                  xác nhận tham dự cho chính mình hoặc cho cả các thành viên còn lại trong hộ.
                </li>
                <li>
                  • <strong>Email &amp; SĐT riêng cho từng người:</strong> Dù nằm chung 1 nhóm, bạn
                  vẫn lưu được email hoặc số điện thoại riêng của từng thành viên để gửi riêng khi
                  cần.
                </li>
                <li>
                  • <strong>Chỉ cần gửi 1 lần là tính xong cho cả nhóm:</strong> Gửi email/SMS cho ≥
                  1 thành viên trong nhóm hoặc đánh dấu đã trao 1 thiệp giấy là nhóm tự chuyển sang{" "}
                  <em>Đã gửi</em>.
                </li>
                <li>
                  • <strong>Phản hồi &amp; ăn uống tách biệt từng người:</strong> Mỗi người trong
                  nhóm có trạng thái riêng (<em>Tham dự / Phân vân / Không dự</em>) và ghi chú ăn
                  chay, dị ứng riêng.
                </li>
                <li>
                  • <strong>Tự kiểm soát sức chứa &amp; khóa riêng:</strong> Bạn có thể điều chỉnh
                  số người đi cùng (<code>− 0 +</code>) hoặc khóa riêng từng nhóm mà không ảnh hưởng
                  tới các nhóm khác.
                </li>
              </ul>
            </section>

            {/* Section 2 */}
            <section id="khach-le-tu-dong" className="scroll-mt-8 space-y-3">
              <h2 className="font-serif text-2xl font-semibold">Khách lẻ &amp; nhóm tự động</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Mỗi <strong>khách lẻ</strong> khi tạo trên InviteMe tự động là một lời mời gồm 1
                người (1 link RSVP riêng). Bạn <strong>không cần tạo nhóm thủ công</strong> cho từng
                khách lẻ — chỉ cần gom nhóm đối với những người thực sự đi chung hoặc nhận chung một
                thiệp.
              </p>
              <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 text-xs leading-relaxed text-sky-950 sm:text-sm">
                <Info className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden="true" />
                <div>
                  <strong>Lưu ý về hiển thị tên trên bìa thiệp:</strong> Nếu nhóm chưa đặt tên riêng
                  và bạn gửi link cho 1 thành viên cụ thể (ví dụ <em>Anh Minh Đức</em>), thiệp tự
                  động cá nhân hóa lời mời cho đúng người đó kèm <em>“&amp; người thân”</em>.
                </div>
              </div>
            </section>

            {/* Section 3 */}
            <section id="tao-va-sua" className="scroll-mt-8 space-y-4">
              <h2 className="font-serif text-2xl font-semibold">
                Cách tạo, thêm &amp; chỉnh sửa nhóm trên InviteMe
              </h2>

              <div className="space-y-4 text-sm leading-relaxed">
                <div className="rounded-2xl border border-border bg-card p-5 space-y-2">
                  <h3 className="font-semibold text-foreground">
                    1. Gom nhóm nhanh khi Import Excel
                  </h3>
                  <p className="text-muted-foreground">
                    Mỗi dòng trong file Excel là <strong>1 người có tên</strong>. Điền giống nhau
                    một số nguyên dương ở cột <strong>Mã nhóm nhận chung thiệp</strong> (ví dụ{" "}
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">1</code>,{" "}
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">2</code>) để tự gom
                    các thành viên gia đình thành 1 lời mời; để trống nếu là khách đi lẻ:
                  </p>
                  <div className="overflow-x-auto pt-2">
                    <table className="w-full min-w-[440px] rounded-xl border border-border text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Mã nhóm nhận chung thiệp</th>
                          <th className="px-3 py-2 font-semibold">Họ và tên</th>
                          <th className="px-3 py-2 font-semibold">Mối quan hệ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        <tr>
                          <td className="px-3 py-2 font-mono font-semibold" rowSpan={3}>
                            1
                          </td>
                          <td className="px-3 py-2">Trần Minh</td>
                          <td className="px-3 py-2 text-muted-foreground">Họ hàng</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2">Lê Hoa</td>
                          <td className="px-3 py-2 text-muted-foreground">Họ hàng</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2">Trần Bé Bông</td>
                          <td className="px-3 py-2 text-muted-foreground">Họ hàng</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-mono text-muted-foreground">(trống)</td>
                          <td className="px-3 py-2">Bùi Đức Mạnh</td>
                          <td className="px-3 py-2 text-muted-foreground">Bạn bè</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-card p-5 space-y-1.5">
                  <h3 className="font-semibold text-foreground">
                    2. Xem &amp; chỉnh sửa trong trang Khách mời
                  </h3>
                  <ul className="space-y-1.5 text-muted-foreground">
                    <li>
                      • Nhóm từ 2 người trở lên được hiển thị thành <strong>1 khung nhóm</strong>,
                      bên trong là từng dòng thành viên ngang hàng rõ ràng.
                    </li>
                    <li>
                      • Bấm trực tiếp vào <strong>dòng khách</strong> để mở ngăn kéo chi tiết, sửa
                      Email / SĐT, ghi chú ăn uống hoặc đặt tên nhóm nội bộ.
                    </li>
                    <li>
                      • Dùng mục <strong>Quản lý nhóm</strong> hoặc cụm <strong>− 0 +</strong> trong
                      ngăn kéo để điều chỉnh hạn mức người đi cùng.
                    </li>
                    <li>
                      • Bấm biểu tượng <strong>thùng rác</strong> trên dòng thành viên để gỡ đúng
                      người đó khỏi nhóm, hoặc lưu trữ khách lẻ (có thể khôi phục tại tab{" "}
                      <strong>Đã lưu trữ</strong>).
                    </li>
                  </ul>
                </div>

                <div className="rounded-2xl border border-border bg-card p-5 space-y-1.5">
                  <h3 className="font-semibold text-foreground">
                    3. Theo dõi trạng thái gửi &amp; RSVP tại mục Thiệp &amp; RSVP
                  </h3>
                  <ul className="space-y-1.5 text-muted-foreground">
                    <li>
                      • Cột <strong>Thiệp mời</strong> gắn <strong>1 lần trên dòng nhóm</strong>:{" "}
                      <em>Chưa gửi</em>, <em>Đã gửi Onl</em>, <em>Đã trao tay</em>, hoặc{" "}
                      <em>Onl · Trao tay</em>.
                    </li>
                    <li>
                      • Cột <strong>SL tham dự</strong> hiện gọn theo dạng <code>1 / 2 khách</code>{" "}
                      (nhóm) hoặc <code>1 / 1</code> (khách lẻ).
                    </li>
                    <li>
                      • Trên cùng có sẵn thanh chuyển nhanh qua{" "}
                      <strong>Gửi thiệp (AI / SMS / Giấy)</strong>, <strong>Cần duyệt (+1)</strong>{" "}
                      và <strong>Nhắc hẹn RSVP</strong>.
                    </li>
                  </ul>
                </div>
              </div>
            </section>

            {/* Section 4 */}
            <section id="thong-ke" className="scroll-mt-8 space-y-3">
              <h2 className="font-serif text-2xl font-semibold">
                Cách đọc số liệu: Nhóm · Khách · Lượt gửi
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Ví dụ tiệc cưới của bạn có <strong>67 lời mời</strong> với tổng{" "}
                <strong>100 khách</strong> có tên trong danh sách:
              </p>
              <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="w-full min-w-[500px] text-left text-xs sm:text-sm">
                  <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Chỉ số trên Dashboard</th>
                      <th className="px-4 py-3 font-semibold">Đơn vị</th>
                      <th className="px-4 py-3 font-semibold">Ý nghĩa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="px-4 py-3 font-semibold">Lời mời đã gửi</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        <code>0 / 67 nhóm</code>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        ≥ 1 người trong nhóm nhận được là tính nhóm đã gửi (không bao giờ vượt
                        67/67).
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold">Khách đã phản hồi</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        <code>0 / 100 khách</code>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        Đếm theo từng đầu người để đặt bàn và tính mâm cỗ chính xác.
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-semibold">Lượt gửi</td>
                      <td className="px-4 py-3 text-muted-foreground">Số lượt thực tế</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        Gửi cả 2 email cho 2 vợ chồng trong cùng 1 nhóm → tính 1 nhóm đã gửi, 2 lượt
                        gửi.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 5 */}
            <section id="meo-phan-loai" className="scroll-mt-8 space-y-3">
              <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-5 text-sm leading-relaxed text-amber-950">
                <Lightbulb className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="space-y-1.5">
                  <p className="font-semibold">
                    Mẹo: Đừng nhầm Nhóm (Party) với Mối quan hệ (Group)
                  </p>
                  <p className="text-xs sm:text-sm text-amber-950/90">
                    <strong>Mối quan hệ</strong> (Gia đình, Họ hàng, Bạn bè, Đồng nghiệp) chỉ dùng
                    để lọc và xếp ngồi chung bàn. Còn <strong>Nhóm chung thiệp</strong> chỉ dành cho
                    những người đi cùng nhau và trả lời RSVP chung 1 link. Với bạn bè độc thân, hãy
                    để mỗi người 1 khách lẻ và gắn chung Mối quan hệ = <em>Bạn bè</em>.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 6: FAQ */}
            <section id="faq" className="scroll-mt-8 space-y-3">
              <h2 className="font-serif text-2xl font-semibold">Câu hỏi thường gặp</h2>
              <div className="space-y-2.5">
                {FAQS.map((item) => (
                  <details
                    key={item.q}
                    className="group rounded-2xl border border-border bg-card p-4 open:border-primary/40"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-foreground">
                      <span>{item.q}</span>
                      <span className="shrink-0 text-sm font-bold text-primary transition-transform group-open:rotate-45">
                        +
                      </span>
                    </summary>
                    <p className="mt-3 border-t border-border/60 pt-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.a}
                    </p>
                  </details>
                ))}
              </div>
            </section>

            {/* Related Articles */}
            <section className="space-y-3 border-t border-border pt-8">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Bài viết liên quan
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {RELATED.map((r) => (
                  <div
                    key={r.title}
                    className="flex flex-col justify-between gap-2 rounded-2xl border border-border bg-card p-4 text-xs"
                  >
                    <span className="font-medium text-foreground">{r.title}</span>
                    <span className="w-fit rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Bottom CTA */}
            <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:flex-row sm:items-center">
              <div className="space-y-0.5">
                <p className="font-semibold text-sm text-foreground">
                  Cần bắt đầu lên danh sách ngay?
                </p>
                <p className="text-xs text-muted-foreground">
                  Mở đám cưới của bạn để thêm khách, gom nhóm và theo dõi RSVP.
                </p>
              </div>
              <Link
                href="/weddings"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:brightness-105"
              >
                <span>Mở danh sách đám cưới</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* Right sticky TOC matching WedSites Intercom layout */}
          <aside className="hidden lg:block">
            <div className="sticky top-8 space-y-2 border-l border-border pl-4 text-xs">
              <p className="font-semibold uppercase tracking-wide text-muted-foreground">
                Trong bài viết này
              </p>
              <nav aria-label="Mục lục bài viết" className="space-y-2">
                {TOC.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="block text-muted-foreground transition hover:text-primary"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
