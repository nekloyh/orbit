import XCTest

/// Chạy bản Release trong iPhone Simulator (.github/workflows/ios.yml): những gì chỉ hỏng trong vỏ iOS mà e2e của bản web
/// không thấy được. Ảnh chụp từng bước nằm trong artifact `anh-simulator`.
final class OrbitUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = false
    }

    func testGhiKhoanDauMoLaiVanConVaSaoLuuDuoc() {
        app.launch()

        // Vào thẳng màn chào, không kẹt ở màn "Cài Orbit vào màn hình chính" của bản web.
        XCTAssertTrue(text("Chào mừng đến Orbit").waitForExistence(timeout: 60))
        shot("1-man-chao")
        tap("Để sau")
        tap("Để sau")
        tap("Bắt đầu")

        tap("Thêm giao dịch")
        tap("3")
        tap("5")
        shot("2-them-giao-dich")
        tap("Lưu khoản chi")
        XCTAssertTrue(text("35.000").waitForExistence(timeout: 15))
        shot("3-tong-quan")

        // Tắt hẳn rồi mở lại: IndexedDB của vỏ phải còn dữ liệu.
        app.terminate()
        app.launch()
        tap("Giao dịch")
        XCTAssertTrue(text("35.000").waitForExistence(timeout: 30))
        shot("4-mo-lai-van-con")

        // Đường chuyển dữ liệu giữa PWA và app: bảng chia sẻ để xuất, bộ chọn file để nhập.
        tap("Tổng quan")
        tap("Tài khoản và cài đặt")
        tap("Sao lưu và khôi phục")
        shot("5-sao-luu")
        tap("Sao lưu ngay (1 giao dịch)")
        XCTAssertTrue(
            system(["Lưu vào Tệp", "Save to Files", "ActivityListView", "UIActivityContentView"]).waitForExistence(timeout: 30),
            "Bảng chia sẻ không mở"
        )
        shot("6-bang-chia-se")

        app.terminate()
        app.launch()
        tap("Tài khoản và cài đặt")
        tap("Sao lưu và khôi phục")
        tap("Chọn file sao lưu")
        XCTAssertTrue(
            system(["Gần đây", "Recents", "Duyệt", "Browse"]).waitForExistence(timeout: 30),
            "Bộ chọn file không mở"
        )
        shot("7-chon-file")
    }

    private func text(_ part: String) -> XCUIElement {
        app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    private func system(_ names: [String]) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label IN %@ OR identifier IN %@", names, names)).firstMatch
    }

    /// Nút có nhãn đúng bằng `label`, không có thì nút có nhãn bắt đầu bằng `label` (dòng danh sách kèm giá trị bên phải).
    private func tap(_ label: String, line: UInt = #line) {
        let buttons = app.webViews.buttons
        let any = buttons.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
        XCTAssertTrue(any.waitForExistence(timeout: 30), "Không thấy nút \(label)", line: line)
        let exact = buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
        (exact.exists ? exact : any).tap()
    }

    private func shot(_ name: String) {
        Thread.sleep(forTimeInterval: 1) // chờ hiệu ứng trượt xong
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }
}
