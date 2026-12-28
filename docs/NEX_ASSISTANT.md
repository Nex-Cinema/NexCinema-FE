# Nex AI và trải nghiệm đặt vé

NexCinema phục vụ một cụm rạp. Người xem có thể tìm phim, xem giá theo nhóm và thử góc nhìn trước khi giữ ghế. Toàn bộ luồng đặt vé thủ công vẫn hoạt động khi tắt mic hoặc tắt dịch vụ AI.

## Chạy giao diện

Dùng Node.js 24 và [backend Nex Cinema](https://github.com/Nex-Cinema/backend) có API Nex AI. Xem `ai/README.md` trong repo backend để cấu hình giọng nói. Ví dụ dưới đây dùng API ở cổng 5048 và giao diện ở cổng 5188. Đặt `FRONTEND_URL=http://localhost:5188` ở backend và tạo `.env.local` ở frontend.

```dotenv
VITE_API_BASE_URL=/api/v1
NEX_API_PROXY_PORT=5048
VITE_LOCAL_TICKET_DEMO=false
```

```sh
npm ci
npm run dev -- --host localhost --port 5188 --strictPort
```

Biến `NEX_API_PROXY_PORT` chỉ định cổng backend cho Vite. Khi triển khai cùng tên miền, chuyển tiếp `/api/v1` và `/socket.io` đến backend, bao gồm nâng cấp WebSocket. Khi dùng hai tên miền, đặt `VITE_API_BASE_URL` theo địa chỉ API và `VITE_SOCKET_URL` nếu máy chủ Socket.IO riêng. Mọi biến có tiền tố `VITE_` có thể xuất hiện ở trình duyệt. Giữ khóa nhà cung cấp giọng nói ở backend.

Cờ `VITE_LOCAL_TICKET_DEMO=true` chỉ dành cho môi trường thử riêng. Nút phát hành vé thử chỉ hiện khi chạy Vite ở chế độ phát triển, API đã trả trạng thái cổng thanh toán và không có cổng nào khả dụng. Vé thử dùng API giả lập có sẵn, vẫn chiếm ghế trong cơ sở dữ liệu cục bộ và có nhãn riêng. Không nhập thông tin ngân hàng để thử.

## Ảnh phim và bản xem thử

Ưu tiên `HinhAnh` từ rạp, sau đó đến `poster_path`. Nếu có `backdrop_path` thì dùng ảnh này cho khung ngang. Khi phát triển, có thể đặt ảnh đã được phép sử dụng trong thư mục `films/` ngang hàng với `src/`, đặt tên theo `src/data/filmArtwork.json` và thêm tệp ghi nguồn `films/SOURCES.md`. Khởi động lại Vite sau khi thêm thư mục. Git bỏ qua ảnh mẫu và bản build không sao chép chúng. Phim thiếu ảnh sẽ có biểu tượng thay thế.

Bản xem thử giọng nói chỉ hoạt động trên máy cục bộ khi người vận hành chủ động cấu hình. Truyền các biến sau cho tiến trình Vite từ trình khởi chạy riêng. Chúng không có tiền tố `VITE_`.

- `NEX_PREVIEW_WEB_ORIGIN` là địa chỉ HTTP của trang, dùng `localhost` hoặc `127.0.0.1` và cổng Vite thực tế.
- `NEX_PREVIEW_API_ORIGIN` phải trùng địa chỉ HTTP `127.0.0.1` và cổng `NEX_API_PROXY_PORT` của backend.
- `NEX_PREVIEW_VOICE_KEY_FILE` trỏ tới tệp khóa riêng dùng chung với backend, đặt ngoài thư mục dự án. Không đặt nội dung khóa trong mã nguồn, tập tin công khai hoặc biến môi trường trình duyệt.

Vite chỉ thêm khóa cho yêu cầu cùng nguồn trên máy cục bộ ở ba đường dẫn `capabilities`, `preview-chat` và `preview-call` của trợ lý. Thiếu khóa hoặc cấu hình không khớp sẽ vô hiệu hóa chế độ này. Tài khoản đăng nhập luôn do khách tự nhập.

## Cách trải nghiệm

| Thao tác | Kết quả mong đợi |
| --- | --- |
| Nhập “Hai vé phim hành động sau 7 giờ tối” | Xem suất chiếu, giờ kết thúc, ghế liền nhau và tổng giá. Nếu không có suất, chọn thay đổi được đề xuất. |
| Bấm **Gọi Nex AI** và cho phép mic | Nói “A lô” rồi hỏi về một bộ phim. Cứ nói chen khi cần. Bấm **Kết thúc** để dừng phiên. |
| Nói “Chờ mình nghĩ chút” rồi hỏi tiếp | Nex chờ trong cùng cuộc gọi. Hỏi về nội dung phim không tự tìm ghế. |
| Nói “Đổi sang ghế đôi nhé” | Giữ các điều kiện trước đó và kiểm tra lại giá, sức chứa. Bấm bút chì để sửa câu mà Nex nghe sai. |
| Hỏi “Còn bao nhiêu chỗ?” hoặc “Giá vé bao nhiêu?” | Xem sức chứa còn trống của phòng hoặc khoảng giá của các nhóm ghế phù hợp. |
| Bấm **So sánh** | Đối chiếu tối đa ba suất vừa xem theo tổng tiền, giờ, định dạng và vị trí ghế. |
| Nhấn nút xem ghế trên thẻ vé hoặc nói “Cho mình xem sơ đồ ghế” ở chế độ cục bộ | Khi có gợi ý, mở sơ đồ cho suất đang chọn. Nếu chưa đăng nhập, đi qua bước đăng nhập trước. |
| Hỏi “Phim về giấc mơ” hoặc “Phim tương tự” | Tìm theo nội dung hoặc tìm phim khác cùng thể loại hay đạo diễn. |
| Lưu hai phim rồi mở biểu tượng trái tim | Chỉ gửi danh sách mã phim cho trợ lý khi bấm **Tìm suất cho phim đã lưu**. |
| Đang gọi và đã chọn suất, nói “Cho xem từ ghế D3” | Camera chuyển đến tầm mắt D3, vẫn nghe và nói được. |
| “So sánh góc nhìn A3 và D3” | Hai nút hiện góc mở và độ lệch tâm ước tính. Chạm từng nút để xem mà không thay đổi nhóm ghế. |
| “Thử nhìn sang phải một ghế”, “Tắt đèn”, “Ẩn khán giả” | Điều khiển phòng chiếu 3D trong cuộc gọi. |
| Mở sơ đồ, chọn 3D và xem thử từ ghế | Kiểm tra tầm nhìn. Có thể chuyển về sơ đồ 2D để chọn bằng bàn phím. |
| Vào **Vé của tôi** | Xem mã QR, lưu ảnh vé để dùng khi mất mạng, thêm suất vào lịch và xem trạng thái yêu cầu hoàn tiền. |

Trong chế độ cục bộ, “Mình muốn kết thúc cuộc gọi” dừng phiên. “Tắt mic” chỉ dừng thu tiếng đến khi bấm **Bật mic**. Giọng nói ngắn, tiếng ồn và tên nước ngoài có thể bị nhận sai. Nút dừng luôn khả dụng. Chế độ cục bộ thu từng câu và có thể dừng đọc câu trả lời khi phát hiện tiếng nói mới. Khi không có dịch vụ cục bộ, trình duyệt hỗ trợ nhận dạng có thể đề nghị dùng mic một lần. Cuộc gọi WebRTC dùng cấu hình ở backend và bắt đầu khi người dùng chọn gọi. Chủ trang thử riêng có quyền trò chuyện sau bước xác thực của trang. Bản thông thường cần đăng nhập tài khoản khách.

## Màn hình cuộc gọi

- Mở **Nex AI** hoặc đường dẫn `/?nex=voice`. Mở màn hình này không tự gọi hay xin quyền mic. Nhấn **Chọn mic** để xem danh sách. Nhấn **Thử mic** để đo âm lượng trên máy trong tối đa 15 giây. Tên thiết bị có thể bị [trình duyệt ẩn trước khi cấp quyền](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/enumerateDevices). Chỉ mã thiết bị đã chọn được nhớ trong phiên của tab.
- Nhấn **Gọi Nex AI** để gọi qua WebRTC. Nút **Nói với Nex** ở trang chủ cũng ưu tiên chế độ này khi khả dụng. Nút mic nhỏ trong ô nhập cũng ưu tiên gọi trực tiếp. Khi không có quyền gọi, ứng dụng dùng chế độ cục bộ nếu có.
- Vòng quanh chữ N lấy mẫu trực tiếp từ mic và giọng Nex AI. Mỗi tia ứng với một phần tín hiệu. Màu hồng báo đang nghe, cam báo Nex AI đang nói. Mức sóng trở về nền khi im lặng. Khi hệ thống bật giảm chuyển động, ứng dụng giảm biên độ và số lần cập nhật. Chế độ nhận dạng một câu của trình duyệt không cung cấp luồng âm thanh cho bộ đo.
- Nhấn tên mic để đổi thiết bị ngay trong cuộc gọi. WebRTC dùng [replaceTrack](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/replaceTrack) trên cùng kết nối. Chế độ của rạp nối mic mới vào bộ thu và xóa câu đang thu dở. Nút **Tắt mic** [tắt luồng đầu vào](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/enabled). Biểu tượng loa điều khiển âm thanh trả lời.
- Mở **Hội thoại** để gõ trong cuộc gọi. Khi đang ở sơ đồ hoặc mã QR, bấm biểu tượng tin nhắn cạnh đồng hồ. Dùng Escape để thu ô nhập mà vẫn ở nguyên bước đang xem. Khi có suất phù hợp, sơ đồ ghế mở ngay cạnh Nex trên màn hình rộng hoặc dưới thanh cuộc gọi trên điện thoại. Chạm ghế hoặc nói “Đổi sang D3, D4” rồi hỏi “Tổng bao nhiêu?”. Ghế đôi luôn là một khối. Có thể xem lại ghế gợi ý. Ghế đã đổi giá hoặc không còn trống cần chọn lại.
- Bản xem trước ẩn danh có sáu công cụ trong cuộc gọi. Khi đăng nhập với vai trò khách hàng, Nex có thêm hai công cụ chỉ đọc `get_my_bookings` và `get_my_account_summary`, tổng cộng tám. `list_movies` tra danh mục, `find_tickets` tìm suất và giá, `select_seats` xem hoặc đổi chỗ trên sơ đồ, `prepare_booking` đề nghị xem lại hoặc giữ ghế. `wait_for_user` nhường lời trong im lặng, `end_call` đề nghị gác máy sau lời chào. Ứng dụng có thể bỏ qua đề nghị gác máy khi thiếu lượt nói, nghe lời phủ định, thấy bạn đang chờ hoặc bạn vừa nói tiếp.
- Nói “Chốt suất này” hoặc “Lấy suất thứ hai” để xem lại. Nếu cần đăng nhập, mic tạm tắt và trở về trạng thái trước đó khi đóng biểu mẫu. Mật khẩu chỉ đi đến API đăng nhập.
- **Xác nhận giữ ghế** kiểm tra lại toàn bộ nhóm rồi gửi yêu cầu giữ ghế. Ở rạp mẫu, lệnh trực tiếp “Ghế giữa này ổn đó, đặt đi” có thể giữ chỗ ngay khi đã đăng nhập. Lựa chọn cần hiển thị nhất quán từ đầu câu nói và phải khớp bản chép lời đã hoàn thành của chính lượt này. Tin nhắn gõ và dữ liệu công cụ không cấp quyền tự giữ. Thời hạn đến từ máy chủ.
- Sau khi giữ thành công, QR của rạp mẫu chỉ mở thông tin nhóm ghế và đếm ngược. Người quét mã trên trang riêng vẫn cần quyền truy cập. Gác máy giữ nguyên thẻ. Bấm **Trả ghế** và **Xác nhận trả ghế** để trả sớm. Trang riêng dừng trước thanh toán. Ở bản có cổng thanh toán, QR PayOS và kết quả đặt vé có thể hiện trong cuộc gọi. Chuyển hẳn sang trang khác như VNPay sẽ ngắt cuộc gọi.
- Khi tra lịch, giá hoặc ghế, Nex AI có thể nói một câu ngắn trong lúc chờ kết quả. Phụ đề hiển thị theo phần âm thanh đang phát. Chỉ câu trả lời đã phát xong được dùng làm ngữ cảnh cho lần sau. Nếu đổi ý lúc đang tra, cứ nói chen để hủy yêu cầu cũ. Lúc cần thêm thời gian, nói “Đợi mình nghĩ chút” để Nex chờ.
- Nếu hộp cấp quyền mic che trang, ứng dụng đợi trang hiện lại trước khi mở kết nối. Khi trình duyệt ẩn trang, mic đang hoạt động sẽ tạm tắt. Lúc quay lại, ứng dụng chỉ bật lại mic đã tự tạm tắt. Đóng trang giải phóng mic. Nếu mạng chập chờn, kết nối WebRTC có 15 giây để phục hồi từ trạng thái `disconnected`. Trạng thái `failed` kết thúc cuộc gọi. Không có hẹn giờ tự ngắt sau 5 phút. Phiên gọi có [giới hạn 60 phút](https://developers.openai.com/api/docs/guides/realtime-conversations). Bấm nút đỏ luôn gác máy ngay. Khi Nex gác máy, giao diện báo “Nex AI đã gác máy”.

## Nếu điện thoại nghe chưa rõ

- Vạch xanh ở nút mic chỉ phản ánh âm thanh từ mic điện thoại. Khi Nex nói, vòng cam quanh avatar lấy tín hiệu từ loa của cuộc gọi. Điện thoại vẫn có thể thu tiếng lọt từ loa ngoài. Mở **Chọn mic** để xem [trạng thái khử tiếng vọng](https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackSettings/echoCancellation) mà trình duyệt cung cấp. Thử giảm loa hoặc dùng tai nghe nếu có tiếng vọng.
- Nếu mic bị gián đoạn khi đổi ứng dụng hoặc đổi tai nghe, mở **Chọn mic → Mở lại mic**. Nex giữ kết nối hiện tại và tôn trọng lựa chọn tắt mic. Nếu tiếng bị trình duyệt chặn, nhấn biểu tượng loa.
- Khi máy chủ nhận giọng, trạng thái chuyển sang **Đang nghe bạn nói**. Bản chép tự động có thể về muộn hoặc nghe sai. Mở **Hội thoại**, nhấn bút chì cạnh câu gần nhất, sửa rồi gửi. Câu sửa được gửi bằng chữ trong cùng cuộc gọi. Thao tác này không tự giữ chỗ.
- Sau cuộc gọi trực tiếp, mở **Chi tiết cuộc gọi** để lấy mã hỗ trợ. Máy chủ ghi các mốc kỹ thuật và số lượt nhận, phát, gián đoạn. Báo cáo không chứa giọng, lời thoại, tên mic hoặc thông tin vé. Khi trình duyệt bị đóng đột ngột có thể thiếu báo cáo cuối.

## Chuyển cảnh và giảm chuyển động

- Từ trang chủ, nút nói mở thẳng giao diện cuộc gọi. Vị trí của avatar, tiêu đề và nút kết thúc được giữ ngay khi chờ quyền mic. Bấm **Kết thúc** giải phóng luồng thu và phát trước khi chuyển khung hình.
- Khi thu nhỏ hoặc mở lại cuộc gọi, ứng dụng dùng [View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition) để nối vị trí avatar. Trên trình duyệt thiếu API, thao tác vẫn hoàn tất. Khi bật giảm chuyển động, các chuyển cảnh được bỏ qua và vòng sóng vẫn đo âm lượng.
- Ảnh phim nổi bật trước đó được giữ trong khi chờ ảnh mới tải. Chuyển giữa tìm vé và đặt nhanh giữ nguyên lựa chọn đang nhập. Khi chờ làm mới giá, thẻ vé hiện tại chuyển sang trạng thái chờ và không thể bấm đặt.
- Để kiểm tra trên điện thoại, thử mở bảng mic và bấm Esc hoặc nút đóng. Sau đó thu nhỏ, mở lại, đổi thiết bị và kết thúc. Thử cả khi chặn quyền mic và khi tải chậm.

## Thiết kế và hành vi

- Phim nổi bật dùng ảnh toàn màn hình có lớp nền tối, tựa lớn và nút đặt vé màu đỏ của Nex. Không tự chuyển phim. Các nút trước và sau cùng cử chỉ vuốt làm theo [hướng dẫn carousel của W3C](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/).
- Thanh tìm vé đặt tại mép dưới của ảnh. Người xem có thể chuyển giữa trợ lý và biểu mẫu chọn phim, ngày, suất. Trên điện thoại, giữ ô nhập và nút dừng trong tầm tay. Hội thoại cũ có thể thu gọn.
- Giữ phông Be Vietnam Pro có dấu tiếng Việt và nhịp khoảng cách theo bội số 4 px. Nền trắng ấm, chữ than, đỏ cho hành động chính và trạng thái chọn. Xanh đậm biểu thị giá tiết kiệm. Mỗi trạng thái đều có chữ, biểu tượng hoặc thuộc tính hỗ trợ.
- Vé đề xuất có đường xé và sơ đồ thu nhỏ dựng từ các vị trí thật. Trên màn hình rộng, thẻ vé nằm cạnh cuộc trò chuyện. Trên màn hình hẹp, thẻ vé nằm ngay dưới tin nhắn cuối. [Ảnh phim minh họa và nguồn](../public/films/SOURCES.md) chỉ dùng cho dữ liệu thử. Thay bằng ảnh được cấp phép khi triển khai. Phông chữ có [giấy phép OFL](../public/fonts/OFL.txt).
- `BaseModal` dùng tùy chọn `native` cho hộp thoại gốc, trả tiêu điểm về nút mở và hỗ trợ Escape theo [hướng dẫn của W3C](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). Ctrl+K hoặc ⌘K mở tìm kiếm. Khi thiết bị yêu cầu giảm chuyển động, ứng dụng mở sơ đồ 2D trước.
- Việc xem đề xuất và so sánh hoàn toàn chỉ đọc. Theo [hướng dẫn về xác nhận trong hội thoại](https://developers.google.com/assistant/conversation-design/confirmations), thay đổi ngân sách hoặc tên phim chưa chắc chắn cần lựa chọn rõ ràng. Chỉ lệnh xác nhận rõ ràng trong rạp mẫu mới cho phép giữ ghế bằng giọng nói. Không có công cụ thanh toán.
- `verifiedSelection` đối chiếu mã suất, phim, thời gian, mã và tên ghế, sức chứa, trạng thái và tổng giá với sơ đồ mới. Nếu một ghế thay đổi, yêu cầu chọn lại cả nhóm. `useLiveSeats` theo dõi phòng Socket.IO của suất chiếu. Khi chỉ có HTTP, trình duyệt đợi thay đổi bằng `?after=PhienBan`. Việc tải sơ đồ tạm dừng khi tab bị ẩn và tiếp tục khi trở về. Máy chủ kiểm tra lần cuối trong giao dịch giữ ghế.
- **Lưu ảnh vé** tạo tệp PNG trên thiết bị từ vé đã thanh toán còn hiệu lực, chưa soát, có mã QR do API trả về. Tệp chứa mã vào rạp cho cả nhóm. Giữ riêng tư. Vé thử có nhãn riêng. Sau khi hủy vé, hãy xóa ảnh cũ. Hệ thống soát vé vẫn kiểm tra trạng thái hiện tại.
- Cả giữ ghế lẫn thanh toán đều truyền `TongTienDuKien` để dừng khi giá thay đổi. Khi danh sách cổng thanh toán thiếu hoặc mất kết nối, chỉ đề nghị thử lại. Mã QR PayOS dùng [thời hạn Unix theo giây](https://payos.vn/docs/api/). Khi mở lại mã, giao diện theo dõi giao dịch hiện có. Chỉ hiển thị vé đã xác nhận khi trạng thái giao dịch và phiếu đặt khớp.
- Trang thanh toán chỉ mở giao dịch mới nếu còn ít nhất 30 giây. Khi thử lại cùng yêu cầu, trình duyệt dùng lại `Idempotency-Key`. Khi đã có đơn chờ, đổi cổng vẫn dùng mã đơn đó. Nếu rạp nhận tiền sau khi hết hạn, ứng dụng ẩn QR và hướng khách đến mục hoàn tiền.
- Giờ chiếu theo Việt Nam, độc lập múi giờ của thiết bị. Tệp [iCalendar](https://www.rfc-editor.org/rfc/rfc5545.html) dùng giờ UTC, thời lượng thật, không chứa mã QR hay mã phiếu đặt.
- Nhận dạng giọng nói của một số trình duyệt có thể dùng [dịch vụ bên ngoài](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). Chỉ bật sau khi người dùng đồng ý. Không lưu bản ghi âm trong lịch sử hội thoại. Đóng hộp thoại, ẩn trang hoặc hết thời gian phiên sẽ giải phóng mic.

## Kiểm thử

```sh
npm run lint
node --test tests/*.test.mjs tests/*.test.js
npm run build
```

Các kịch bản trình duyệt dùng Playwright bên ngoài ứng dụng. Chỉ dùng với cơ sở dữ liệu thử có phim và suất chiếu trong tương lai. Khách hàng mẫu là `khachhang01`, mật khẩu `123456`. Kịch bản hai khách hàng tạo thêm `nex_demo_viewer` nếu cần. Các kịch bản giữ ghế chạy tuần tự và không gửi thanh toán.

```sh
qa="$(mktemp -d)"
npm install --prefix "$qa" playwright@1.64.1 @axe-core/playwright@4.14.1 jsqr@1.4.0 pngjs@7.0.0
"$qa/node_modules/.bin/playwright" install chromium firefox webkit
export NODE_PATH="$qa/node_modules" NEX_TEST_URL=http://localhost:5188
node tests/browser/keyboard.cjs
node tests/browser/program.cjs
node tests/browser/recovery.cjs
EXPECT_NEX_AI=true node tests/browser/discovery.cjs
AXE=1 node tests/browser/compare.cjs
AXE=1 SCAN_TICKET=1 node tests/browser/wallet.cjs
AXE=1 node tests/browser/wallet-pending.cjs
AXE=1 node tests/browser/checkout.cjs
node tests/browser/voice.cjs
node tests/browser/commands.cjs
for engine in chromium firefox webkit; do
  ENGINE="$engine" node tests/browser/speech-engines.cjs
  ENGINE="$engine" node tests/browser/call.cjs
  ENGINE="$engine" node tests/browser/call-android.cjs
  ENGINE="$engine" node tests/browser/call-booking.cjs
  ENGINE="$engine" QR_SCAN=1 node tests/browser/call-workspace.cjs
  ENGINE="$engine" node tests/browser/motion.cjs
done
REDUCED=1 node tests/browser/motion.cjs
WIDTH=1280 node tests/browser/motion.cjs
AXE=1 ENGINE=chromium WIDTH=375 node tests/browser/concierge.cjs
AXE=1 ENGINE=chromium WIDTH=1280 node tests/browser/concierge.cjs
ENGINE=firefox WIDTH=1280 node tests/browser/concierge.cjs
ENGINE=webkit WIDTH=375 node tests/browser/concierge.cjs
node tests/browser/live-seats.cjs
TEST_HTTP_ONLY=1 node tests/browser/live-seats.cjs
TEST_3D=1 node tests/browser/live-seats.cjs
```

`motion.cjs` tạo mic ảo im lặng, trì hoãn cấp quyền và so sánh vị trí các nút trước và sau khi kết nối. Bài thử ghi số khung hình và thời gian giữa các khung trong lúc mở, thu nhỏ, phóng to và đóng. Kết quả đo tùy máy. Bộ kiểm thử không yêu cầu tốc độ khung hình cố định.

`call.cjs` dùng các thiết bị âm thanh ảo và mô phỏng kết nối cuộc gọi. Bài thử kiểm tra nói chen, chờ người dùng, phục hồi sau khi mất kết nối tạm thời và nhắn trong cùng phiên. Bài thử đo vùng sáng trên canvas khi im lặng và có tiếng, kiểm tra đổi mic khi tắt tiếng, lỗi thay mic, ngắt kết nối, thu nhỏ cuộc gọi và 11 kích thước màn hình. Có thể thêm `AXE=1` khi chạy với Chromium. Bài thử không cần khóa dịch vụ hoặc tài khoản khách hàng.

`call-android.cjs` kiểm tra riêng luồng mic và loa, trạng thái khử vọng, phụ đề đến muộn, sửa câu vừa nói, mở lại mic và báo cáo kỹ thuật trên màn hình điện thoại. Chromium mô phỏng Pixel 7. Cần thử thêm trên máy thật để đánh giá độ vọng trong phòng.

`call-workspace.cjs` kiểm tra các thao tác chạm, lời nói và nhắn tin trên cùng sơ đồ, các lượt chào bị ngắt, mã QR, thanh toán và vé. Kết nối giọng nói và mọi giao dịch trong kịch bản này được mô phỏng. `QR_SCAN=1` bật giải mã QR từ ảnh chụp.

`call-booking.cjs` dùng đề xuất thật từ máy cục bộ. Mặc định kịch bản mô phỏng cuộc gọi, đăng nhập và mọi yêu cầu ghi dữ liệu. Để kiểm tra giữ rồi trả ghế trên cơ sở dữ liệu mẫu, đặt `NEX_TEST_DEMO_HOLD=1` và truyền mật khẩu thử qua `NEX_TEST_DEMO_PASSWORD`. Chế độ này chỉ chạy tại `http://localhost:5188`. Kịch bản dùng bản chép lời kiểm thử và cả nút xác nhận để tạo hai lượt giữ rồi trả ghế, đọc lại tồn kho và kiểm tra mã QR. Không gửi yêu cầu thanh toán.

`speech-engines.cjs` dùng luồng Web Audio tổng hợp ở tần số gốc của trình duyệt, cần đầu ra âm thanh hoạt động (có thể dùng thiết bị âm thanh ảo trên CI). `voice.cjs` và `commands.cjs` cần ffmpeg và dịch vụ AI cục bộ. Chúng phát các mẫu giọng tổng hợp cố định qua mic thử của Chromium. Đặt `NEX_DYNAMIC_TEST_VOICE=1` để tạo âm thanh mới và kiểm tra các biến thể phát âm. `checkout.cjs` chặn tất cả các thao tác giữ ghế, thanh toán và đối soát, dùng phản hồi giả lập cho PayOS. `wallet.cjs` cần ít nhất một vé sắp xem. Dùng biến `CAPTURES` trỏ tới thư mục đã tạo nếu muốn lưu ảnh chụp. Không chia sẻ ảnh chứa mã QR, thông tin cá nhân hoặc bí mật thanh toán. Các phép kiểm tra tự động bổ sung cho việc kiểm thử với người dùng và thiết bị thật.
