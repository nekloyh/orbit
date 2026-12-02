# Việc bị chặn

Lệnh hoặc việc không làm được khi phát triển v0.2 và v0.3, và việc đã làm thay.

| Ngày | Việc | Vì sao bị chặn | Đã làm thay |
|---|---|---|---|
| 01/12/2026 | `git push origin main` và `git push origin v0.3.1` (phát hành v0.3.1) | Mạng máy đổi giữa chừng: cổng 22 tới github.com bị từ chối (`Connection refused`), HTTPS tới GitHub báo `x509: certificate signed by unknown authority` (mạng kiểm tra TLS). Trước đó cùng phiên push v0.3.0 vẫn được. | Không lách (không đổi cổng, không tắt kiểm tra chứng chỉ). Đã commit và gắn tag v0.3.1 trên máy; bản live vẫn là v0.3.0. Khi mạng cho phép, chạy `git push origin main && git push origin v0.3.1`, GitHub Actions sẽ kiểm tra và triển khai. **Đã giải quyết:** cùng ngày mạng thông lại, đã push main cùng tag v0.3.1 và v0.4.0; bản live lên thẳng v0.4.0. |

## Push v0.5.1 lỗi mạng (01/12/2026): đã giải quyết, v0.5.1 và v0.5.2 lên cùng lúc

`git push origin main` và `git push origin v0.5.1` báo `Connection closed by 57.155.223.240 port 22` (hai lần). Commit và tag v0.5.1 đã có sẵn ở máy, chưa lên GitHub nên bản live vẫn là v0.5.0. Không đổi cách đẩy (không dùng remote khác); thử lại khi mạng ổn: `git push origin main && git push origin v0.5.1`.
