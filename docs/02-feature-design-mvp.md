# Phase 2 · Thiết kế tính năng và xác định MVP

**Đặc tả sản phẩm v0.1 · Chờ duyệt Phase 2**  
Cơ sở là [BRD/SRS Phase 1](01-business-analysis.md) đã được chủ sản phẩm xác nhận cùng các đề xuất hiện tại. Tài liệu này nối tiếp mục 5 của BRD. Các mã BG, BR và UC giữ nguyên nghĩa. Mã F dùng để truy vết từ yêu cầu đến phạm vi phát hành và nghiệm thu.

**Phân biệt hai lộ trình** — Phase 2 của quá trình phân tích là tài liệu này. Trong các bảng sản phẩm, R1 là MVP, R2 và R3 lần lượt là Phase 2 và Phase 3 của sản phẩm.

**Kết quả cần đạt ở R1** — Một giảng viên có thể tự đưa khóa học qua kiểm duyệt đến xuất bản. Một học viên có thể tự ghi danh, xem bài và tiếp tục trên thiết bị khác. Khi một video lỗi, vận hành có thể xác định nguyên nhân và khôi phục mà không làm gián đoạn người đang học bản đã phát hành.

## 6. Yêu cầu chức năng

### 6.1. Cơ sở đã duyệt và giới hạn quyết định

| Cơ sở Phase 1 | Hệ quả cho thiết kế tính năng |
|---|---|
| CH1 · Ghi danh miễn phí, tự phục vụ | Khách xem đề cương công khai. Cần đăng nhập và ghi danh để xem bài. Không hết hạn ghi danh khi khóa còn mở |
| CH2 · Một chủ khóa, duyệt độc lập | Admin cấp quyền dạy. Chủ khóa soạn và xuất bản. Người duyệt không được là chủ khóa kể cả khi có cả hai vai trò |
| CH3 · Bản sửa độc lập | Người học tiếp tục thấy bản đã phát hành đến khi chủ khóa thay bằng bản đã duyệt. Gỡ vi phạm chặn lượt truy cập mới |
| CH4 · Một video chính mỗi bài, nhiều tài liệu tùy chọn | Nháp có thể thiếu video. Khi gửi duyệt, mọi bài cần video sẵn sàng. Tạm từ chối nguồn dưới 360p, không nâng độ phân giải |
| CH5 · Học tự do, tự đánh dấu | Không khóa bài theo thứ tự. Lưu riêng mốc xem và kết quả hoàn thành. Thay video giữ hoàn thành nhưng đặt lại mốc xem |
| CH6 · Thông báo trong ứng dụng | Giảng viên nhận kết quả kể cả khi đã rời màn hình tải. Vận hành phụ trách lỗi cách ly, kiểm duyệt phụ trách vi phạm |
| CH7 · Chưa có số liệu tải và ngân sách | Định nghĩa phép đo, giữ mở ngưỡng. Không suy ra giới hạn dung lượng, số người dùng hay mức chi phí từ tên gọi MVP |

**Quy ước đọc bảng** — Mỗi dòng là một tính năng có thể kiểm thử. Cột đầu nêu hành động và mục đích. Cột thứ hai nêu tác nhân, đầu vào và đầu ra theo chiều →. Hai cột tiếp theo tách quy tắc xử lý khỏi kiểm tra và ngoại lệ. Cột cuối là tiêu chí chấp nhận tối thiểu. Ưu tiên M = Must Have, S = Should Have, C = Could Have. M là điều kiện phát hành R1. S và C nằm ngoài cam kết R1. Các lựa chọn triển khai chi tiết bổ sung dưới đây là đề xuất của Phase 2.

### 6.2. M1 · Tài khoản và phân quyền

UC01–02, UC17 · BR01, BR07, BR11, BR15. Người dùng có thể giữ nhiều vai trò. Thay đổi vai trò hiển thị không làm phát sinh quyền.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F01 M · Đăng ký để bắt đầu học | Khách · Email, mật khẩu, xác minh → tài khoản học viên | Xác minh liên hệ trước khi kích hoạt. Mặc định chỉ cấp quyền học | Sai định dạng cho sửa. Email đã dùng không tạo trùng. Xác minh hết hạn cho gửi lại | Dùng xác minh hợp lệ một lần tạo đúng một tài khoản chưa có quyền dạy |
| F02 M · Đăng nhập, duy trì phiên và đăng xuất | Người dùng · Thông tin đăng nhập hoặc phiên → phiên hợp lệ hoặc kết thúc phiên | Xác thực, kiểm tra tài khoản, khôi phục trang đang mở nếu còn quyền | Sai thông tin trả lỗi chung. Hết phiên yêu cầu đăng nhập lại. Tài khoản bị khóa không được tiếp tục thao tác | Đăng xuất rồi dùng lại phiên cũ không đọc được thư viện. Phiên hết hạn khi tải cho phép xác thực lại và tìm phiên tải còn hạn |
| F03 M · Khôi phục mật khẩu | Người dùng · Email, xác minh, mật khẩu mới → kết quả đặt lại | Phản hồi yêu cầu thống nhất, xác minh một lần, kết thúc các phiên cũ sau khi đổi | Xác minh sai, hết hạn hoặc đã dùng thì từ chối và hướng dẫn yêu cầu mới | Mật khẩu cũ và mã đã dùng đều không còn hiệu lực. Tài khoản bị khóa vẫn bị khóa |
| F04 M · Kiểm soát quyền theo đối tượng | Hệ thống · Người dùng, hành động, đối tượng → cho phép hoặc từ chối | Kiểm tra vai trò, sở hữu, quan hệ bài–khóa, ghi danh và trạng thái hiện hành khi thao tác | Thiếu quyền hoặc sai đối tượng thì chặn, không trả tệp hoặc thay đổi dữ liệu | Thay mã bài sang khóa khác khi xin tải, xem hoặc lưu tiến độ đều bị chặn nếu thiếu quyền |
| F05 M · Quản lý hồ sơ cơ bản | Người dùng · Tên hiển thị → hồ sơ đã lưu | Chỉ cho sửa tên của mình, hiển thị email và vai trò hiện tại | Tên trống bị từ chối. Không nhận thay đổi quyền qua hồ sơ | Tên mới còn sau đăng nhập lại, quyền và chủ sở hữu khóa không đổi |

[ĐX] Dùng email cho xác minh tài khoản và khôi phục truy cập ở R1. Đây là thư phục vụ tài khoản. Thông báo về khóa học và xử lý video vẫn chỉ nằm trong ứng dụng. Cơ chế phiên và lựa chọn JWT sẽ được đánh giá khi thiết kế kiến trúc.

### 6.3. M2 · Quản lý khóa học

UC03–05, UC10–12, UC17 · BR01, BR03, BR09–11, BR14–15.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F06 M · Tạo và sửa khóa để chuẩn bị nội dung | Giảng viên · Tiêu đề, mô tả, danh mục → nháp có chủ sở hữu | Cho lưu thiếu nội dung. Sửa khóa đang mở tạo nháp riêng. Sửa bản đã duyệt làm mất hiệu lực phê duyệt cho bản sửa | Kiểm tra chủ và phiên bản đang sửa. Nếu có cập nhật mới hơn thì chặn ghi đè, cho tải lại | Sửa tiêu đề trong nháp không đổi tiêu đề công khai. Hai cửa sổ lưu xung đột không làm mất bản mới |
| F07 M · Tổ chức chương | Chủ khóa · Tên chương, thứ tự, thao tác → đề cương mới | Thêm, đổi tên, sắp xếp, xóa trong nháp | Tên trống bị chặn. Xóa chương có bài phải hiển thị ảnh hưởng và yêu cầu xác nhận | Đổi thứ tự được giữ sau tải lại. Hủy xóa giữ nguyên tất cả bài |
| F08 M · Biên soạn bài và gắn nội dung | Chủ khóa · Chương, tiêu đề, mô tả, video → bài trong nháp | Tạo, sửa, chuyển chương, sắp xếp và bỏ bài. Giữ danh tính bài khi di chuyển. Chỉ một video chính hiện hành | Chặn chuyển sang khóa khác hoặc gắn nguồn trái quyền. Bỏ bài không xóa tệp còn được tham chiếu | Chuyển chương không làm mất hoàn thành. Bài thiếu video được lưu nháp nhưng bị chặn khi gửi duyệt |
| F09 M · Đính kèm tài liệu học | Chủ khóa · Bài, tệp, tên tài liệu → danh sách tệp và kết quả kiểm tra | Thêm nhiều tệp, đổi tên hoặc gỡ. Chỉ cho dùng tệp qua kiểm tra loại, dung lượng và an toàn | Tệp bị nghi ngờ được cách ly. Khi chưa kiểm tra xong phải chờ hoặc gỡ khỏi nháp | Tệp lỗi không tải xuống được. Gỡ tệp lỗi cho phép gửi lại nếu các điều kiện khác đạt |
| F10 M · Phân loại và khám phá khóa | Admin, khách, học viên · Danh mục, bộ lọc → danh sách và đề cương | Admin tạo, đổi tên, ngừng dùng danh mục. Khách xem mô tả và tiêu đề bài của bản công khai | Không ngừng danh mục còn khóa trước khi chuyển chúng. Khóa bị gỡ không trả nội dung qua liên kết cũ | Lọc đúng danh mục, không lộ nháp, đường dẫn phát hay tệp đính kèm |
| F11 M · Kiểm tra, gửi và rút bản duyệt | Chủ khóa · Bản nháp → danh sách lỗi hoặc bản chờ duyệt | Kiểm tra BR09 và mọi video, cố định bản gửi. Rút trước quyết định để sửa | Liệt kê tất cả lỗi theo chương và bài. Chặn sửa trực tiếp khi đang duyệt, chặn rút quyết định đã hoàn tất | Hai bài lỗi cùng xuất hiện trong một lần kiểm tra. Gửi lặp không sinh hai yêu cầu duyệt |
| F12 M · Xuất bản đúng bản đã duyệt | Chủ khóa · Bản đã duyệt → bản công khai mới | Kiểm tra lại quyền, quyết định, nội dung và trạng thái gỡ. Thay trọn bản công khai, cập nhật danh mục và thư viện | Nếu video mất tính sẵn sàng, quyết định cũ hoặc khóa bị gỡ chưa giải quyết thì giữ nguyên trạng thái trước yêu cầu | Người học thấy toàn bộ bản cũ hoặc toàn bộ bản mới. Không xuất hiện đề cương mới đi kèm nguồn sai bản |
| F13 M · Xem trước để kiểm tra chất lượng | Chủ khóa, người duyệt được giao · Bản và bài → chế độ xem thử | Cho xem video sẵn sàng và tài liệu đạt kiểm tra của đúng bản, tách khỏi luồng học | Chưa sẵn sàng thì hiện trạng thái. Mất phân công thì từ chối lần mở mới | Xem thử không tạo ghi danh, mốc xem hoặc hoàn thành của học viên |

Gỡ khóa và duyệt nội dung thuộc F37. Xóa một bài khỏi bản nháp không đồng nghĩa với xóa vật lý video. F18 xử lý vòng đời tệp.

### 6.4. M3 · Quản lý video phía giảng viên

UC06–07, UC10, UC19 · BR01–05, BR08, BR13–14.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F14 M · Khởi tạo tải trực tiếp | Chủ khóa · Bài, tên, loại, kích thước, nhận dạng tệp → phiên và hướng dẫn gửi | Gắn phiên với người, bài và bản nguồn. Cấp quyền gửi giới hạn cho đúng tệp | Kiểm tra quyền sửa, hạn mức và loại khai báo. Sai thì không cấp quyền gửi | Video lớn được gửi thẳng tới nơi lưu trữ. Không đi qua máy chủ xử lý yêu cầu nghiệp vụ |
| F15 M · Tải nhiều phần và tiếp tục | Chủ khóa · Phiên, tệp đã chọn → phần đã nhận và phần còn thiếu | Hiển thị dung lượng đã xác nhận, cho tạm dừng, kết nối lại và đối chiếu phần thiếu. Gia hạn quyền gửi khi phiên còn hợp lệ | Sai tệp dù trùng tên thì yêu cầu chọn lại. Phiên hết hạn phải tạo mới. Mất quyền thì dừng cấp quyền gửi | Ngắt mạng rồi mở lại, chọn đúng tệp chỉ gửi phần chưa xác nhận. Phần gửi lại không làm tỷ lệ vượt 100% |
| F16 M · Xác nhận nhận đủ tệp | Hệ thống, chủ khóa · Phiên và bằng chứng từ nơi lưu trữ → đã tải hoặc lỗi có thể sửa | Đối chiếu tệp, kích thước và tính toàn vẹn. Chấp nhận xác nhận từ trình duyệt và tín hiệu lưu trữ theo mọi thứ tự | Thiếu phần thì hướng dẫn tiếp tục. Sai đối tượng không được ghi nhận. Tệp sai toàn vẹn cần thay | Đóng trang sau phần cuối vẫn được ghi nhận qua đối chiếu. Đạt 100% truyền dữ liệu chưa tự bật xem trước |
| F17 M · Theo dõi video và chọn bản thay thế | Chủ khóa · Bài hoặc bản nguồn → trạng thái, thông tin nguồn, các chất lượng, bước tiếp theo | Tách tiến độ gửi khỏi hàng chờ và xử lý. Hiện thời lượng, độ phân giải, định dạng, lần cập nhật và mã hỗ trợ. Thay tệp tạo nguồn mới | Kết quả cũ không được thay thế lựa chọn mới. Không hiển thị ước lượng khi chưa có dữ liệu | Rời trang rồi quay lại thấy đúng bản và trạng thái. Thay video trong nháp không đổi nội dung học viên đang xem |
| F18 M · Hủy, xóa và dọn tệp | Chủ khóa, hệ thống · Phiên hoặc bản nguồn, xác nhận → hủy hoặc kết quả dọn | Ngừng sử dụng, kiểm tra tham chiếu, dọn nguồn, tệp tạm, ảnh và toàn bộ bản phát không còn dùng. Thu dọn cả phiên bỏ dở theo hạn | Chặn xóa bản đang duyệt hoặc phục vụ. Dọn lỗi giữ ca mở, không khôi phục quyền xem. Ghi lý do | Hủy lúc đang xử lý không gắn kết quả đến muộn. Xóa xong không còn tệp riêng của bản đó và không mất tệp dùng chung |

### 6.5. M4 · Xử lý video theo sự kiện

UC07–10, UC18–20 · BR02–06, BR13, BR16. Đây là hợp đồng hành vi cần quan sát. Cách định tuyến, thông điệp, thời gian chờ và cấu hình FFmpeg thuộc giai đoạn thiết kế kỹ thuật.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F19 M · Tiếp nhận và phát yêu cầu xử lý | Hệ thống · Sự kiện lưu nguồn và phiên đã xác minh → yêu cầu cho đúng bản | Đối chiếu sự kiện với F16. Chỉ phát yêu cầu sau xác minh. Rà soát tệp đã nhận thiếu sự kiện và yêu cầu chưa chuyển thành công | Bỏ qua sự kiện tệp đầu ra, trùng, cũ hay đã hủy. Ghi bất thường nếu không khớp | Sự kiện đến trước xác nhận, sau xác nhận, đến hai lần hoặc bị thiếu đều dẫn đến đúng một kết quả nghiệp vụ cho bản hợp lệ |
| F20 M · Xếp hàng và nhận việc nền | Hệ thống, tiến trình xử lý · Yêu cầu hợp lệ → công việc chờ hoặc đang xử lý | Nhận việc theo năng lực, cho xử lý song song các video khác nhau, ghi nhận kết quả trước khi kết thúc trách nhiệm xử lý | Nếu tiến trình mất liên lạc thì phát hiện việc bị kẹt và chuyển phục hồi. Chặn kết quả từ lần thử mất hiệu lực | Khi hai tiến trình nhận cùng việc chỉ một kết quả được dùng. Dừng một tiến trình không làm các việc khác biến mất |
| F21 M · Kiểm tra nguồn và đọc metadata | Hệ thống · Tệp đã nhận → thông tin nguồn hoặc lý do từ chối | Kiểm tra an toàn, định dạng thực, khả năng giải mã, thời lượng, độ phân giải, codec và âm thanh nếu có | Sai định dạng thực, tệp hỏng, không có hình hoặc dưới mức hỗ trợ thì yêu cầu thay. Lỗi đọc tạm thời chuyển F24 | Đổi đuôi tệp hỏng không vượt kiểm tra. Nguồn 480p hợp lệ được nhận đúng thông số |
| F22 M · Chuyển mã FFmpeg và tạo ảnh | Hệ thống · Nguồn đạt kiểm tra → các mức chất lượng, ảnh, danh sách phát HLS và đoạn video | Tạo các mức phù hợp trong 360p, 480p, 720p. Không nâng độ phân giải. Tạo ảnh đại diện và bộ phát thích ứng cơ bản | Thiếu mức bắt buộc, dừng giữa chừng hoặc quá hạn thì giữ kết quả riêng và chuyển xử lý lỗi | Nguồn ngang chuẩn 720p có ba mức, 480p có hai, 360p có một. Mọi mức đều phát thử được và có ảnh đại diện |
| F23 M · Xác nhận bộ kết quả | Hệ thống · Kết quả xử lý và danh tính lần thử → sẵn sàng hoặc lỗi | Kiểm tra danh sách phát, các đoạn được tham chiếu, ảnh và metadata. Chỉ công nhận bản còn hiệu lực. Đồng bộ kết quả cho giảng viên, kiểm duyệt và vận hành | Thiếu đoạn thì chưa sẵn sàng. Nếu đã hủy hoặc bị thay thì loại kết quả muộn, chuyển dọn tệp | Xóa một đoạn trong bộ kiểm thử phải chặn gửi duyệt. Tín hiệu cũ không làm bản đã xong quay lại đang xử lý |
| F24 M · Thử lại và cách ly lỗi | Hệ thống, vận hành · Lỗi, lịch sử lần thử → phục hồi, cần thay tệp hoặc ca DLQ | Phân biệt lỗi nguồn với lỗi tạm. Thử lại có khoảng chờ và giới hạn, hết lượt thì đưa vào DLQ, báo vận hành và chủ khóa | Lỗi nguồn xác định không tự thử vô hạn. Bản bị hủy không được chạy lại. Nếu cách ly thất bại thì giữ dấu vết và cảnh báo | Mô phỏng lỗi tạm rồi thành công cho một bộ kết quả. Lỗi kéo dài dừng đúng chính sách, có một ca truy vết được |
| F25 M · Phát hiện việc bị bỏ sót | Hệ thống, vận hành · Lịch sử mốc và tuổi công việc → cảnh báo hoặc đối chiếu | Phân biệt chưa nhận sự kiện, chờ lâu, xử lý mất liên lạc và đã hoàn tất chưa cập nhật | Thiếu dữ liệu thì báo chưa xác định. Kiểm tra hiệu lực trước phục hồi, tránh khởi động lại việc còn chạy | Tạo một tệp đã nhận nhưng không có việc và một việc đang chạy hợp lệ. Chỉ tệp bị sót được đưa xử lý bổ sung |

### 6.6. M5 · Học tập

UC03, UC13–16 · BR04, BR07, BR11–12.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F26 M · Ghi danh miễn phí | Học viên · Khóa đang mở → quyền học và mục thư viện | Kiểm tra tài khoản và khóa ngay khi ghi danh. Dùng lại quan hệ đã có | Khách được hướng dẫn đăng nhập. Khóa vừa bị gỡ thì từ chối và không cấp quyền | Nhấn hai lần hoặc gửi lại sau mất mạng chỉ tạo một mục và giữ tiến độ |
| F27 M · Thư viện và đề cương cá nhân | Học viên · Tài khoản và khóa → danh sách khóa, bài và tiến độ | Hiện bản công khai hiện hành, bài gần nhất còn khả dụng và tỷ lệ hoàn thành. Cho chọn bài bất kỳ | Khóa bị gỡ hiện không khả dụng, không trả tệp. Bài gần nhất bị bỏ thì cho chọn lại | Hai học viên có thư viện độc lập. Học viên mới có thể mở bài cuối ngay |
| F28 M · Mở bài và tài liệu riêng tư | Học viên, hệ thống · Bài hoặc tệp → quyền truy cập giới hạn đúng nội dung | Xác minh tài khoản, ghi danh, bản công khai và quan hệ bài–khóa cho mỗi lần mở, cấp mới hoặc gia hạn | Thiếu quyền, bị khóa hoặc nội dung bị gỡ thì từ chối. Không cấp đường dẫn nguồn gốc | Người chưa ghi danh không mở được tài liệu, danh sách phát hoặc đoạn video chỉ bằng sao chép liên kết, kể cả khi CDN đã lưu nội dung |
| F29 M · Phát video qua CDN | Học viên · Quyền xem và chất lượng → video đang phát | Phát HLS, tự điều chỉnh theo mạng trong các mức hiện có, cho đổi mức, tua và tạm dừng | Mạng yếu thì thử mức thấp hơn nếu có. Khi quyền hết hạn kiểm tra lại, nếu bị từ chối thì dừng và giữ mốc đã lưu | Đổi chất lượng không đổi bài hay tạo tiến độ mới. Nguồn một mức vẫn phát được. Khôi phục sau gián đoạn từ mốc khả dụng |
| F30 M · Lưu và tiếp tục đa thiết bị | Học viên, hệ thống · Người, bài, bản nguồn, vị trí, phiên học → mốc đã xác nhận | Lưu định kỳ, khi dừng và khi rời bài nếu có mạng. Cho tua ngược. Phiên học mới ưu tiên so với bản ghi cũ đến trễ | Ngoài thời lượng thì từ chối. Mất mạng thì báo chưa lưu và thử đồng bộ lại khi còn quyền. Thay nguồn thì mở từ đầu | Lưu 12 phút 30 giây trên máy A, mở máy B tại mốc đó, tua về phút 8 và lưu. Bản ghi trễ của A không ghi đè phút 8 |
| F31 M · Hoàn thành và tính tiến độ | Học viên · Bài đã mở, xác nhận → kết quả bài và tỷ lệ khóa | Tự đánh dấu. Đếm mỗi bài hiện hành tối đa một lần. Giữ kết quả khi xem lại hoặc thay video cùng bài, báo bài đã cập nhật | Không nhận hoàn thành cho bài ngoài khóa hoặc đã gỡ. Tải lại đề cương khi bản thay đổi | Đánh dấu lặp vẫn là 3/4 bài. Thêm một bài mới thành 3/5. Đổi video cùng bài giữ kết quả nhưng không kế thừa vị trí |

### 6.7. M6 · Thông báo trong ứng dụng

UC07–12, UC18, UC20 · BR07, BR16. Các thông báo chỉ phản ánh kết quả đã được ghi nhận. Khi bấm mở, hệ thống kiểm tra lại quyền hiện tại.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F32 M · Báo nhận tệp | Hệ thống, giảng viên · F16 thành công → thông báo đã nhận | Ghi rõ tên bài, đã nhận đủ và còn chờ xử lý | Không báo khi chỉ mới truyền xong ở trình duyệt. Nếu gửi lỗi thì thử gửi riêng | Mở lại ứng dụng thấy đúng một thông báo nhận tệp, chưa có lời mời xuất bản |
| F33 M · Báo kết quả chuyển mã | Hệ thống, giảng viên, vận hành · Kết quả cuối → thông báo có hướng xử lý | Thành công dẫn tới xem trước. Tệp lỗi đề nghị thay. DLQ cho chủ khóa mã hỗ trợ và vận hành chi tiết ca | Không báo thất bại cuối khi còn tự thử. Không để thông báo lặp hoặc cũ làm thay đổi trạng thái | Lỗi tạm rồi thành công chỉ báo kết quả thành công. Sau khôi phục DLQ, mở ca cũ thấy kết quả mới |
| F34 M · Báo quyết định khóa học | Hệ thống, chủ khóa, người duyệt, học viên · Sự kiện khóa → thông báo đúng nhóm | Gửi yêu cầu tới người duyệt, quyết định và lý do tới chủ khóa, thay đổi bản công khai hoặc gỡ tới người đã ghi danh | Không gửi nháp cho học viên. Không lộ lý do kiểm duyệt nội bộ. Lỗi gửi không đảo quyết định | Trả lại bản sửa chỉ báo chủ khóa. Xuất bản bản sửa báo đúng người học, không gửi cho người ngoài khóa |
| F35 M · Tra cứu thông báo | Người dùng · Tài khoản, lựa chọn thông báo → danh sách cá nhân, trạng thái đã đọc | Sắp mới trước, cho mở đối tượng còn quyền và đánh dấu đã đọc | Đối tượng đã gỡ thì báo không còn khả dụng. Từ chối đọc hoặc đánh dấu thay người khác | Đọc trên một thiết bị rồi mở lại vẫn thấy đã đọc. Khi gửi thông báo lỗi, trạng thái tại màn hình gốc vẫn chính xác |

### 6.8. M7 · Quản trị và vận hành

UC11–12, UC17–20 · BR05–06, BR10–11, BR13–16.

| ID · Tính năng và mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| F36 M · Quản lý tài khoản và quyền dạy | Admin · Tài khoản, hành động, lý do → quyền mới và lịch sử | Tra cứu, cấp hoặc thu quyền dạy, khóa hoặc mở tài khoản. Giữ lịch sử học và quyền sở hữu | Chặn tự nâng quyền, khóa quản trị viên cuối, hành động thiếu lý do. Thu quyền dạy không tự gỡ khóa công khai | Người bị thu quyền không thể xin phiên tải tiếp theo. Khóa người học chặn mở bài mới và không xóa tiến độ |
| F37 M · Kiểm duyệt và gỡ khóa | Người duyệt · Bản gửi, quyết định, lý do → duyệt, trả lại hoặc gỡ | Xem trước, kiểm tra từng bài, ghi quyết định đúng bản. Khi gỡ, ẩn khỏi danh mục và dừng cấp truy cập mới. Muốn mở lại phải giải quyết lý do và duyệt lại | Chặn tự duyệt, quyết định trên bản đã rút và gỡ thiếu lý do. Cảnh báo tình huống có quyết định đồng thời | Trả lại chỉ rõ mục cần sửa. Duyệt chưa tự xuất bản. Gỡ xong, liên kết cũ không cấp lượt xem mới cho học viên đã ghi danh |
| F38 M · Bảng theo dõi khóa, video và hàng chờ | Admin, vận hành · Khoảng thời gian, khóa, trạng thái → tổng hợp và danh sách chi tiết | Hiện số khóa chờ duyệt, video theo trạng thái, việc tồn, tuổi việc lâu nhất, lần thử, lỗi, DLQ, thời điểm cập nhật. Cho tra theo mã hỗ trợ | Kiểm tra quyền xem chi tiết. Thiếu phép đo thì báo chưa có dữ liệu, không thay bằng số 0 | Từ số ca DLQ mở đúng danh sách cùng bộ lọc và xem được lịch sử từng lần thử, không nhầm số lần thử với số video |
| F39 M · Xử lý ca lỗi và chạy lại có kiểm soát | Vận hành · Ca, người nhận, lý do và hành động → kết quả can thiệp | Nhận ca, kiểm tra nguyên nhân, chạy lại một bản còn hiệu lực, bàn giao thay nguồn hoặc đóng có lý do. Mở lại nếu phục hồi thất bại | Từ chối khi đã chạy, đã hủy, mất nguồn hoặc bị thay. Không có thao tác bỏ qua kiểm tra để ép sẵn sàng | Hai người cùng chạy lại chỉ một yêu cầu được nhận. Lịch sử cũ còn nguyên, có kết quả và người chịu trách nhiệm |
| F40 M · Truy vết và báo cáo cơ bản | Admin có quyền · Đối tượng, thời gian → lịch sử và số liệu đối chiếu | Ghi người, thời điểm, hành động, lý do và kết quả của quyết định nhạy cảm. Thống kê ghi danh, xuất bản, ca mới, mở lại và đóng | Chặn sửa lịch sử qua giao diện. Hạn chế dữ liệu cá nhân. Thiếu dấu vết quyết định thì không xác nhận thao tác quản trị đã hoàn tất | Đối chiếu tồn đầu kỳ + mới + mở lại − đóng = tồn cuối kỳ. Truy được ai gỡ khóa và ai cho chạy lại video |

### 6.9. Tình huống giao nhau giữa các module

| Sự kiện | Hành vi phải nhất quán | Tính năng liên quan |
|---|---|---|
| Phiên đăng nhập hết hạn khi tải | Đăng nhập lại, kiểm tra quyền và hạn phiên tải riêng. Chỉ gửi tiếp phần thiếu nếu còn hợp lệ | F02, F04, F14–16 |
| Thay video trong lúc bản cũ còn xử lý | Chỉ bản được chọn mới đủ điều kiện gắn vào nháp. Không làm thay đổi bản đang học. Không xóa nguồn còn tham chiếu | F08, F12, F17–18, F23 |
| Rút yêu cầu đồng thời với duyệt | Chỉ hành động hợp lệ đầu tiên có hiệu lực. Bên còn lại thấy trạng thái mới và phải xem lại trước khi tiếp tục | F11, F34, F37, F40 |
| Học viên đang học khi bản sửa ra mắt | Giữ kết quả theo đúng bài. Nếu đổi nguồn thì lần mở mới bắt đầu từ đầu, thông báo thay đổi. Không nhận mốc cũ ghi lên nguồn mới | F12, F27–31, F34 |
| Đang xem thì bị gỡ hoặc khóa tài khoản | Chặn mở, xin mới hoặc gia hạn ngay khi quyết định có hiệu lực. Thời gian tối đa cho quyền phát đã cấp còn mở, phải chốt trước phát hành | F04, F28–30, F36–37 |
| Lỗi gửi thông báo sau xử lý thành công | Vẫn xem trước và gửi duyệt được. Chỉ phục hồi việc gửi, không chuyển mã lại | F11, F13, F23, F33, F35 |

## 7. Yêu cầu phi chức năng ở mức sản phẩm

Đề xuất dùng các phép thử dưới đây cho bản thử nghiệm. Tính đúng đắn của quyền, dữ liệu và nội dung là điều kiện bắt buộc. Ngưỡng hiệu năng, độ sẵn sàng và chi phí cần số liệu thực nghiệm, chưa phải SLA.

| Thuộc tính | Phép đo và bối cảnh | Mục tiêu đề xuất và căn cứ |
|---|---|---|
| Hiệu năng và mở rộng | Đo p95 mở bài, lưu nháp, lưu tiến độ và độ trễ bắt đầu phát. So sánh cùng tải học khi có và không có nhiều video đang xử lý | Không buộc người dùng chờ chuyển mã để hoàn thành thao tác khác. Xác lập biên suy giảm chấp nhận được từ thử nghiệm người dùng |
| Tính sẵn sàng | Tỷ lệ yêu cầu nghiệp vụ hợp lệ thành công, tỷ lệ bắt đầu phát trong giờ học. Tách lỗi quyền và lỗi dịch vụ | Bài đã phát hành vẫn mở được khi tạm dừng xử lý nguồn mới. Chọn khung đo theo giờ học thực tế |
| Tin cậy | Tuổi việc lâu nhất, số tồn, tỷ lệ sẵn sàng theo bản nguồn, thời gian xử lý theo phút nguồn, tỷ lệ thử lại và số ca DLQ | Mỗi bản đã nhận có kết quả hoặc ca đang theo dõi. Trong thử nghiệm phục hồi, không mất việc hoặc công nhận trùng. Tách tệp sai khỏi lỗi nền tảng |
| Bảo mật và riêng tư | Thử ma trận quyền với liên kết sao chép, nội dung đã lưu tại CDN, tài khoản bị khóa và khóa đã gỡ | Mọi truy cập trái quyền trong bộ nghiệm thu đều phải bị chặn. Đo riêng thời gian quyền đã cấp còn hiệu lực sau thu hồi |
| Khả năng sử dụng | Thử mất mạng, chuyển thiết bị, dùng bàn phím điều khiển phát, đọc lỗi và tự tiếp tục | Người dùng phân biệt được cần chờ, gửi tiếp, thay nguồn hay liên hệ hỗ trợ. Kiểm chứng qua thao tác thực tế |
| Quan sát và bảo trì | Tra cứu theo mã hỗ trợ, đối chiếu lịch sử và thực hiện lại quy trình phục hồi trên môi trường thử | Nhân viên đúng quyền xác định được bước lỗi và khôi phục ca hợp lệ từ công cụ vận hành mà không chỉnh dữ liệu thủ công |
| Chi phí và phân phối | Chi phí mỗi phút nguồn sẵn sàng, chi phí mỗi giờ xem, tỷ lệ yêu cầu và dung lượng phục vụ từ bộ nhớ đệm CDN | Đo riêng chi phí tạo nội dung và chi phí xem. Theo dõi cả chi phí thử lại để tránh che khuất nguồn lãng phí |

## 8. Danh mục tính năng và lộ trình phát hành

**Cách ước lượng** — Thấp là thay đổi cục bộ ít trạng thái. Vừa là thay đổi có quyền, lưu trữ hoặc đồng bộ giữa màn hình. Cao là nhiều bên phối hợp, xử lý lỗi bất đồng bộ, phụ thuộc dịch vụ ngoài hoặc cần kiểm chứng chất lượng. Mức này diễn tả độ phức tạp tương đối, không quy đổi thành số ngày. Dấu ✓ chỉ lần đầu dự kiến cung cấp. Tính năng tiếp tục tồn tại ở các bản sau.

| Feature | MVP | Phase 2 | Phase 3 | Priority | Complexity |
|---|:---:|:---:|:---:|---|---|
| F01–04 · Tài khoản, khôi phục, phiên, quyền | ✓ | — | — | Must Have | Cao |
| F05 · Hồ sơ tối thiểu | ✓ | — | — | Must Have | Thấp |
| F06–08 · Khóa, chương, bài và bản sửa | ✓ | — | — | Must Have | Cao |
| F09 · Tài liệu đính kèm | ✓ | — | — | Must Have | Vừa |
| F10 · Danh mục và đề cương công khai | ✓ | — | — | Must Have | Vừa |
| F11–13 · Gửi duyệt, xuất bản, xem trước | ✓ | — | — | Must Have | Cao |
| F14–16 · Tải trực tiếp, tiếp tục và xác nhận | ✓ | — | — | Must Have | Cao |
| F17–18 · Theo dõi, thay nguồn, hủy và xóa | ✓ | — | — | Must Have | Cao |
| F19–20 · Sự kiện, hàng chờ và nhận việc | ✓ | — | — | Must Have | Cao |
| F21–23 · Kiểm tra, FFmpeg, ảnh và HLS đến 720p | ✓ | — | — | Must Have | Cao |
| F24–25 · Retry, DLQ và phát hiện việc bị sót | ✓ | — | — | Must Have | Cao |
| F26–27 · Ghi danh và thư viện | ✓ | — | — | Must Have | Vừa |
| F28–29 · Nội dung riêng tư và trình phát qua CDN | ✓ | — | — | Must Have | Cao |
| F30–31 · Tiếp tục và hoàn thành | ✓ | — | — | Must Have | Cao |
| F32–35 · Thông báo trong ứng dụng | ✓ | — | — | Must Have | Vừa |
| F36–37 · Quản trị, duyệt và gỡ | ✓ | — | — | Must Have | Cao |
| F38–40 · Giám sát, xử lý ca, báo cáo cơ bản | ✓ | — | — | Must Have | Cao |
| F41 · Thanh toán khóa học | — | ✓ | — | Should Have | Cao |
| F42 · Coupon và khuyến mãi | — | ✓ | — | Could Have | Vừa |
| F43 · Đánh giá khóa học | — | ✓ | — | Should Have | Vừa |
| F44 · Bình luận | — | ✓ | — | Could Have | Vừa |
| F45 · Quiz và bài kiểm tra | — | ✓ | — | Should Have | Cao |
| F46 · Chứng chỉ hoàn thành | — | ✓ | — | Should Have | Vừa |
| F47 · Phân tích hiệu quả khóa học | — | ✓ | — | Should Have | Cao |
| F48 · Thông báo nâng cao | — | ✓ | — | Should Have | Vừa |
| F49 · 1080p cho nguồn phù hợp | — | ✓ | — | Could Have | Vừa |
| F50 · Livestream | — | — | ✓ | Could Have | Cao |
| F51 · Phát thích ứng nâng cao | — | — | ✓ | Should Have | Cao |
| F52 · AI tạo phụ đề | — | — | ✓ | Should Have | Cao |
| F53 · AI tóm tắt bài học | — | — | ✓ | Could Have | Cao |
| F54 · AI đề xuất khóa học | — | — | ✓ | Could Have | Cao |
| F55 · Phân tích hành vi học tập | — | — | ✓ | Should Have | Cao |

### 8.1. Đặc tả sơ bộ các tính năng sau MVP

Các dòng sau là giả thuyết sản phẩm để đánh giá khi lập kế hoạch R2 và R3. Ưu tiên và độ phức tạp nằm ở bảng trên. Các tiêu chí là ví dụ nghiệm thu cho phạm vi đề xuất, chưa xác lập chính sách thương mại.

| ID · Mục đích | Tác nhân · Đầu vào → Đầu ra | Xử lý nghiệp vụ | Kiểm tra và ngoại lệ | Tiêu chí nghiệm thu đề xuất |
|---|---|---|---|---|
| F41 · Bán quyền học | Học viên · Khóa, đơn và kết quả thanh toán → quyền học, lịch sử mua | Cấp quyền khi xác nhận giao dịch đúng đơn. Đối chiếu hoàn tiền theo chính sách | Sai số tiền hoặc trạng thái chưa rõ thì chờ đối chiếu, chưa cấp quyền | Hai xác nhận cùng giao dịch chỉ tạo một quyền. Thanh toán thất bại không mở bài |
| F42 · Khuyến mãi có giới hạn | Admin, học viên · Mã, đơn, điều kiện → giá cuối | Áp dụng mã đúng khóa, thời hạn và hạn mức. Ghi nhận lượt dùng theo giao dịch | Từ chối mã hết hạn, hết lượt hoặc không phù hợp | Hai đơn tranh lượt cuối chỉ một đơn hưởng ưu đãi đó |
| F43 · Thu nhận đánh giá | Học viên · Khóa đã học, điểm, nhận xét → đánh giá và điểm tổng hợp | Một đánh giá hiện hành mỗi học viên mỗi khóa, cho cập nhật | Chặn người chưa đủ điều kiện hoặc tự đánh giá khóa mình dạy | Sửa điểm thay giá trị cũ, không tăng số người đánh giá |
| F44 · Thảo luận bài | Học viên, giảng viên, kiểm duyệt · Bài, nội dung → bình luận hoặc phản hồi | Chỉ thành viên có quyền xem, cho báo cáo và ẩn vi phạm | Từ chối nội dung trống, người mất quyền không đọc được thảo luận riêng | Ẩn bình luận làm nội dung biến mất khỏi màn hình học, còn lịch sử kiểm duyệt |
| F45 · Kiểm tra kiến thức | Giảng viên, học viên · Bộ câu hỏi, đáp án, bài làm → điểm và kết quả | Cố định đề theo lượt làm, chấm theo quy tắc của đề | Chặn vượt lượt và gửi lại bài đã chấm | Sửa đề sau khi nộp không đổi điểm cũ. Gửi lặp không phát sinh lượt mới |
| F46 · Xác nhận hoàn thành | Học viên, hệ thống · Kết quả và điều kiện cấp → chứng chỉ có thể xác minh | Gắn chứng chỉ với người, khóa và bộ tiêu chí tại thời điểm cấp | Chưa đủ điều kiện thì nêu mục còn thiếu. Chứng chỉ đã thu hồi không còn hợp lệ | Yêu cầu cấp lại cùng kết quả không tạo nhiều chứng chỉ độc lập |
| F47 · Đo hiệu quả khóa | Chủ khóa · Khóa, khoảng thời gian, phiên bản → tỷ lệ ghi danh và hoàn thành | Tổng hợp theo người học và bản nội dung, giải thích mẫu số | Chặn xem khóa khác. Nhóm không có học viên hiển thị chưa có dữ liệu | Một học viên học lại nhiều lần chỉ được tính một lần trong cùng nhóm |
| F48 · Nhắc học theo tùy chọn | Người dùng · Kênh, lịch, tùy chọn → thông báo theo lịch | Tôn trọng lựa chọn kênh, múi giờ, hủy nhận và chống gửi trùng | Kênh lỗi thì thử lại có giới hạn. Không gửi nhắc cho khóa đã gỡ | Hủy nhận trước giờ gửi chặn lời nhắc đang chờ, không ảnh hưởng thư khôi phục tài khoản |
| F49 · Đọc rõ nội dung chi tiết | Giảng viên, hệ thống · Nguồn phù hợp, chính sách → thêm 1080p | Chỉ tạo khi nguồn đủ chất lượng và được bật. Giữ các mức cơ bản | Nguồn thấp hơn không tạo 1080p. Lỗi bổ sung không hỏng bản đã phát hành | Bật cho nguồn 1080p hợp lệ có thêm mức chọn, nguồn 720p vẫn giữ mức tối đa cũ |
| F50 · Dạy trực tiếp | Giảng viên, học viên · Lịch, quyền, tín hiệu → phòng học trực tiếp | Chủ phòng bắt đầu và kết thúc, thành viên hợp lệ tham dự | Sai lịch hoặc thiếu quyền bị chặn. Mất kết nối cho vào lại khi còn phiên | Kết thúc buổi học chặn tham gia lại và không ảnh hưởng bài ghi sẵn |
| F51 · Giảm gián đoạn khi mạng thay đổi | Hệ thống · Đặc tính nguồn và dữ liệu phát → cấu hình chất lượng tối ưu | So sánh với HLS cơ bản trên cùng mẫu mạng và thiết bị | Thiếu dữ liệu hoặc kết quả xấu thì trở lại cấu hình cơ bản | Chỉ mở rộng khi đạt tiêu chí đã định trước về gián đoạn, độ rõ và chi phí trên mẫu kiểm chứng |
| F52 · Tạo phụ đề có kiểm duyệt | Giảng viên · Nguồn âm thanh và ngôn ngữ → bản nháp có mốc thời gian | Sinh bản nháp, cho chỉnh và duyệt trước khi hiện cho học viên | Thiếu tiếng hoặc ngôn ngữ chưa hỗ trợ thì báo lý do. Thay nguồn làm mất hiệu lực bản cũ | Học viên chỉ thấy phụ đề đã duyệt cho đúng nguồn, có thể bật và tắt |
| F53 · Hỗ trợ ôn bài | Giảng viên · Bản lời đã kiểm tra → tóm tắt có tham chiếu | Tạo nháp gắn mốc bài, chủ khóa kiểm tra trước công bố | Thiếu dữ liệu hoặc nguồn đã đổi thì giữ lại để xem xét | Không tự công khai bản nháp. Mốc tham chiếu mở đúng đoạn cho người có quyền |
| F54 · Gợi ý khóa phù hợp | Học viên · Sở thích và tín hiệu được phép dùng → danh sách gợi ý | Lọc khóa khả dụng, cho tắt cá nhân hóa | Không có dữ liệu thì dùng danh mục chung. Loại khóa bị gỡ | Tắt cá nhân hóa loại bỏ tác động của lịch sử riêng trong các gợi ý tiếp theo |
| F55 · Phát hiện điểm bỏ học | Chủ khóa, nhóm sản phẩm · Dữ liệu được phép dùng theo nhóm → phân bố xem và bỏ dở | Tổng hợp theo đoạn và phiên bản, áp dụng giới hạn riêng tư | Dữ liệu thiếu hoặc nhóm quá nhỏ thì không hiển thị suy luận | Báo cáo tách hai bản video khác nhau và không tiết lộ lịch sử cá nhân |

## 9. Phạm vi MVP

### 9.1. Ranh giới của bản phát hành đầu

Đề xuất R1 gồm F01–F40. Đây là 40 hành vi nghiệm thu trong bảy module, có thể dùng chung màn hình và luồng xử lý. Mục tiêu thử nghiệm là đưa được khóa có video lớn đến người học và phục hồi khi có sự cố. Phạm vi quản trị, hồ sơ và thông báo được giới hạn để tập trung vào mục tiêu đó.

| Hành trình | Phần tối thiểu phải dùng được | Chưa đưa vào R1 và lý do |
|---|---|---|
| Tiếp cận khóa | Danh mục đơn giản, tài khoản, tên hiển thị, quyền theo đối tượng, tự ghi danh | Tìm kiếm nâng cao, tổ chức nhiều khách hàng và đồng giảng viên làm tăng số tình huống phân quyền |
| Biên soạn và phát hành | Một chủ, một bản nháp đang sửa cho mỗi khóa theo đề xuất, một bản công khai, duyệt thủ công và gỡ có lý do | Chưa cần cộng tác thời gian thực, so sánh từng thay đổi hoặc khôi phục tùy ý mọi phiên bản. Vẫn giữ bằng chứng quyết định |
| Xử lý video | Tải tiếp tục được, kiểm tra, xử lý nền song song, HLS cơ bản đến 720p, ảnh đại diện, thử lại, DLQ và dọn tệp | 1080p tùy nguồn và tối ưu nâng cao tăng chi phí tạo, lưu và kiểm thử trước khi có dữ liệu giờ xem |
| Học tập | Trình phát web qua CDN, tài liệu riêng tư, tự đánh dấu, tiếp tục trên thiết bị khác | Chưa tải video ngoại tuyến, chưa có ứng dụng di động riêng. Thiết bị ngoại tuyến làm phức tạp thu hồi quyền và đồng bộ |
| Hỗ trợ và quản trị | Hộp thông báo đơn giản, bộ lọc ca lỗi, số liệu tổng hợp, chạy lại từng ca và lịch sử thao tác | Chưa có chạy lại hàng loạt, báo cáo tự thiết kế, xuất dữ liệu, chiến dịch email hay hệ thống hỗ trợ độc lập |
| Kinh doanh và học thuật | Thử nghiệm trọn hành trình miễn phí | Bán khóa, hoàn tiền, thi và chứng chỉ cần quy tắc riêng. Tự đánh dấu chưa đủ làm bằng chứng năng lực |

**Lý do giữ các chức năng phục hồi ngay từ MVP** — Nếu chỉ kiểm thử lần tải thành công, giảng viên phải gửi lại tệp khi việc chuyển mã lỗi và vận hành không thể phân biệt lỗi nguồn với sự cố chung. Nếu cắt kiểm tra quyền trên nội dung được lưu tại CDN, việc ẩn nút phát sẽ không đủ để bảo vệ bài học. Hai nhóm này là tiêu chí phát hành.

**Rủi ro mở rộng quá sớm** — Thanh toán thay đổi vòng đời quyền học khi có hoàn tiền. Bình luận cần người xử lý vi phạm. Livestream có yêu cầu vận hành theo lịch và độ trễ riêng. AI đòi hỏi quyền sử dụng dữ liệu và quy trình kiểm tra đầu ra. Làm đồng thời khiến khó xác định người dùng bỏ cuộc vì lỗi tải, khó học hay vướng thủ tục mua. Khi thiếu nguồn lực, ưu tiên thu hẹp định dạng được hỗ trợ và mức chi tiết báo cáo sau khi thống nhất với chủ sản phẩm. Giữ nguyên kiểm tra quyền, khả năng phục hồi và tính toàn vẹn của bản đã duyệt.

### 9.2. Nghiệm thu xuyên suốt trước khi mở thử nghiệm

| Mã · Mục tiêu | Điều kiện và thao tác | Bằng chứng đạt | Phạm vi |
|---|---|---|---|
| A1 · BG1 | Giảng viên tải tệp lớn hợp lệ, ngắt mạng sau nhiều phần, chọn nhầm tệp cùng tên rồi chọn lại đúng tệp | Từ chối ghép sai, không gửi lại phần đã xác nhận, một nguồn đúng bài, có số liệu dung lượng gửi lại | F01–04, F06–08, F14–17 |
| A2 · BG2 | Đóng trang sau phần cuối. Thử riêng sự kiện trùng, đảo thứ tự và mất sự kiện | Một bộ kết quả hiện hành mỗi nguồn, đủ chất lượng theo đầu vào, có ảnh và hai mốc thông báo riêng | F16–17, F19–25, F32–35 |
| A3 · BG3 | Nhiều nguồn được xử lý đồng thời. Dừng một tiến trình khi người khác đang sửa nháp và xem bài đã phát hành | Tiếp tục lưu, xem và ghi mốc được. Việc bị gián đoạn được phục hồi. Có so sánh độ trễ với mức nền | F06, F20, F24–25, F28–30, F38 |
| A4 · BG4 | Gửi khóa có tài liệu lỗi và video thiếu đoạn. Sửa rồi duyệt, thay nguồn trước xuất bản. Duyệt lại và phát hành | Có danh sách lỗi, chặn quyết định cũ, chỉ phát hành bản mới khi hợp lệ, không gián đoạn bản đang học | F06–13, F17, F23, F34, F37 |
| A5 · BG5 | Học viên ghi danh lặp, xem trên hai máy, tua ngược, hoàn thành, mở lại sau khi thay video | Một ghi danh, mốc mới thắng mốc trễ, hoàn thành còn nguyên, nguồn mới bắt đầu từ đầu | F26–31 |
| A6 · BG5 | Sao chép liên kết bài, tài liệu, danh sách phát và đoạn đã lưu tại CDN cho người ngoài. Thử thêm tài khoản bị khóa và khóa bị gỡ | Không cấp quyền trái phép. Đo thời gian phiên cũ dừng theo chính sách được duyệt. Có lịch sử quyết định | F04, F09, F28–29, F36–37, F40 |
| A7 · BG6 | Thử nguồn hỏng, lỗi tạm, lỗi kéo dài, hai người chạy lại cùng ca và hủy trong lúc chạy | Phân loại đúng, dừng tự thử theo giới hạn, chỉ một lần chạy lại có hiệu lực, không gắn kết quả sau hủy, kiểm kê dọn tệp đạt | F18, F21–25, F33, F38–40 |
| A8 · BG2, BG6 | Làm gián đoạn gửi thông báo sau khi video sẵn sàng rồi phục hồi | Chủ khóa xem trước được ngay, nhận một thông báo kết quả sau phục hồi, không phát sinh lượt chuyển mã | F13, F23, F32–35, F38 |

[ĐX] Điều kiện phát hành gồm đạt tiêu chí từng dòng F01–F40 và A1–A8, chốt các chính sách ảnh hưởng đến quyền và xử lý lỗi, có người phụ trách ca DLQ và có số liệu thử tải để chủ sản phẩm chấp nhận phạm vi thử nghiệm. Các bảng trên là kế hoạch nghiệm thu, chưa phải kết quả kiểm thử.

## 10. Lộ trình sản phẩm

### 10.1. Thứ tự kiểm chứng giá trị

| Bản | Kết quả cần kiểm chứng | Thứ tự và phụ thuộc | Căn cứ quyết định bước tiếp |
|---|---|---|---|
| R1 · Phát hành và học miễn phí | Giảng viên xuất bản được nội dung dài. Người học tiếp tục được. Hỗ trợ phục hồi được lỗi | Kiểm chứng tải và phục hồi với tệp mẫu sớm. Nối hành trình từ chủ khóa đến học viên. Sau đó kiểm tra quyền, lỗi vận hành và tải đồng thời | Dùng A1–A8 và BG1–BG6. Xác định nguyên nhân bỏ dở, chi phí trên phút nguồn và giờ xem trước khi mở rộng |
| R2 · Thương mại và đánh giá học tập | Kiểm chứng nhu cầu trả phí và bằng chứng học tập đáng tin cậy | F41 trước F42. Chốt tiêu chí đạt và F45 trước F46 nếu chứng chỉ phụ thuộc điểm. F43–44 cần năng lực kiểm duyệt. F47–48 dùng dữ liệu được phép. F49 theo nhu cầu đọc nội dung chi tiết | Đối chiếu được giao dịch với quyền học, đo được hoàn thành theo phiên bản, đánh giá chi phí tăng thêm và tải hỗ trợ |
| R3 · Học trực tiếp và cá nhân hóa | Đánh giá cải thiện chất lượng xem, khả năng tiếp cận và mức hữu ích của gợi ý | F50 cần thử vận hành theo lịch. F51 dựa trên dữ liệu phát R1. F52 tạo nguồn lời đã duyệt cho F53. Nếu dùng hành vi cho F54 thì cần cơ chế dữ liệu của F55 trước | So sánh với trải nghiệm cơ bản, kiểm tra chất lượng trên mẫu thực, quyền sử dụng dữ liệu và chi phí trên người học được lợi trước khi mở rộng |

R2 và R3 là thứ tự ưu tiên đề xuất, chưa gắn lịch hay cam kết giao toàn bộ. Có thể đưa F49 lên sớm nếu thử nghiệm bài quay màn hình cho thấy chữ không đọc được ở 720p và chi phí được chấp nhận. Nếu tỷ lệ tải bỏ dở cao, ưu tiên sửa F14–16 trước khi thêm mức chất lượng.

### 10.2. Tổng kết và điểm cần xác nhận

**Kết quả** — Bảy module, 40 tính năng đề xuất cho MVP, 15 tính năng sau MVP, tám tình huống nghiệm thu xuyên suốt. Mỗi tính năng R1 có tiêu chí kiểm thử và liên kết tới quy trình Phase 1 ở cấp module.

**Quyết định đề xuất của Phase 2** — Chọn một ứng dụng web cho R1, hồ sơ tối thiểu, một nháp đang sửa bên cạnh bản công khai, HLS cơ bản tối đa 720p, thông báo nghiệp vụ trong ứng dụng, xử lý từng ca DLQ. Dời 1080p sang R2 theo nhu cầu và phát thích ứng nâng cao sang R3. Giữ trung lập về nhà cung cấp và công nghệ hạ tầng đến Phase 3.

**Giả định mới cần duyệt và thông tin còn thiếu**

| Mã | Đề xuất hoặc câu hỏi mở | Thời điểm cần chốt |
|---|---|---|
| P2-01 | Dùng email cho xác minh và khôi phục tài khoản, giữ thông báo nghiệp vụ trong ứng dụng. Một bản nháp đang sửa cho mỗi khóa. Xác nhận đây là phạm vi đủ cho R1 | Khi duyệt Phase 2 |
| P2-02 | Đề xuất thử nghiệm với nguồn ngang từ 360p, cho phép video không tiếng nếu hình hợp lệ. Cần mẫu video dọc, quay màn hình và danh sách loại tài liệu để chốt hỗ trợ. 1080p để ở R2 nếu 720p đủ rõ | Duyệt phạm vi ban đầu ở Phase 2, chốt ma trận tệp tại Phase 4 |
| P2-03 | Chưa có hạn mức tệp, thời lượng, thời gian giữ phiên tải, lưu nguồn, dọn tệp và chính sách thử lại. Cần dữ liệu tệp và yêu cầu lưu giữ | Trước khi chốt xử lý video và dữ liệu ở Phase 4–5 |
| P2-04 | Đã chốt chặn cấp quyền mới sau khi gỡ. Cần giới hạn thời gian phiên đã cấp còn được xem, quy tắc với nội dung đã tải và đầu mối xử lý khẩn cấp | Khi thiết kế bảo vệ nội dung ở Phase 3, kiểm chứng trước phát hành |
| P2-05 | Chưa biết vùng phục vụ, đỉnh tải, giờ xem, ngân sách, thời gian chờ chấp nhận được hoặc lịch trực. Cần chủ sản phẩm và vận hành cung cấp hoặc cho phép lập kịch bản giả định | Ghi giả định ở Phase 3, đánh giá chi phí ở Phase 6 và kế hoạch vận hành ở Phase 7 |

**Điểm dừng** — Chờ xác nhận phạm vi F01–F40, lộ trình F41–F55 và các đề xuất P2-01, P2-02 trước khi chuyển sang Phase 3 về kiến trúc và lựa chọn công nghệ. Các câu hỏi định lượng còn lại được giữ mở, không mặc định thành cam kết.
