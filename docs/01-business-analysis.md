# Nền tảng học trực tuyến | Phase 1 · Phân tích nghiệp vụ và khám phá sản phẩm

**BRD/SRS v0.1 · Bản dự thảo để duyệt nghiệp vụ**  
Đối tượng sử dụng gồm chủ sản phẩm, đại diện giảng viên và học viên, bộ phận kiểm duyệt, vận hành, phát triển và kiểm thử.

**Cách đọc** — [YC] là yêu cầu từ đề bài. [ĐX] là quy tắc đề xuất để các luồng có thể kiểm thử được. [CH] là câu hỏi mở. Các chi tiết bổ sung trong luồng, ngoại lệ và tiêu chí nghiệm thu có tính đề xuất cho đến khi được duyệt. ID dùng để truy vết giữa các phần.

## 1. Tóm tắt điều hành

[YC] Sản phẩm phục vụ ba kết quả. Giảng viên có thể đưa một khóa học từ bản nháp đến xuất bản kể cả khi đường truyền tải video bị gián đoạn. Học viên có quyền có thể xem bài và tiếp tục ở lần học sau. Quản trị viên có thể kiểm duyệt nội dung, phát hiện video bị kẹt và xử lý lỗi có kiểm soát.

**Điểm cần thống nhất trước tiên** là ý nghĩa của “thành công”. Một video có thể đã tải lên đủ dữ liệu nhưng vẫn chưa xem được. Ngay cả khi video đã sẵn sàng, học viên vẫn cần quyền học và khóa học phải ở trạng thái cho phép truy cập. Giao diện, thông báo và báo cáo phải dùng cùng cách hiểu.

[ĐX] Kiểm chứng giá trị bằng một hành trình trọn vẹn. Giảng viên tải một bài dài qua mạng gián đoạn, tiếp tục biên soạn trong lúc chờ xử lý, nhận kết quả và gửi duyệt. Sau khi khóa học được xuất bản, một học viên đăng ký, xem trên hai thiết bị và tiếp tục đúng vị trí. Một học viên khác có liên kết nhưng chưa có quyền phải bị từ chối.

**Phạm vi tài liệu** gồm nhu cầu, tác nhân, quy trình, điều kiện, ngoại lệ và kết quả quan sát được. Chưa chốt danh sách MVP, công nghệ, chi phí, ngưỡng dịch vụ hay kế hoạch sprint. Thanh toán, chứng chỉ, thi, livestream và AI thuộc định hướng sau theo đề bài. Luồng học dưới đây giả định chưa thu phí.

## 2. Phân tích nghiệp vụ

### 2.1. Vấn đề và giá trị cần kiểm chứng

Chưa có dữ liệu vận hành hay phỏng vấn người dùng. Các khó khăn dưới đây là giả thuyết xuất phát từ yêu cầu, cần đối chiếu với người dùng thực tế.

| ID | Tình huống và tổn thất | Kết quả mong muốn | Cách đo trong thử nghiệm |
|---|---|---|---|
| BG1 | Mất mạng gần cuối một video dài khiến giảng viên làm lại và mất thời gian | Giữ phần đã nhận, hướng dẫn tiếp tục | Số phiên gián đoạn hoàn tất qua tiếp tục / số phiên gián đoạn còn hạn. Đo thêm dung lượng phải gửi lại |
| BG2 | Giảng viên không biết có cần tải lại khi hệ thống đang xử lý | Phân biệt đang chờ, đang xử lý, cần hành động và đã xong | Trung vị và p95 từ xác nhận đủ dữ liệu đến sẵn sàng, phân theo thời lượng nguồn. Báo riêng số đang chờ và thất bại |
| BG3 | Đợt tải lên tập trung làm ảnh hưởng lớp đang học | Người dùng vẫn soạn và học trong lúc nhiều video được xử lý | So sánh độ trễ lưu bài, tỷ lệ bắt đầu phát thành công khi tải nền thấp và cao với cùng lượng người học |
| BG4 | Nội dung lỗi lọt qua duyệt hoặc chậm ra mắt vì thiếu lý do từ chối | Chỉ phát hành bản đủ điều kiện, giải thích từng mục bị chặn | Số lượt xuất bản có bài bắt buộc chưa sẵn sàng. Thời gian từ gửi duyệt tới quyết định đầu tiên |
| BG5 | Học viên mất vị trí hoặc bị cấp sai quyền | Tiếp tục được trên thiết bị khác, truy cập đúng người | Số lần tiếp tục đúng bản ghi gần nhất / số lần tiếp tục có dữ liệu. Theo dõi riêng sự cố cấp quyền sai |
| BG6 | Lỗi lặp làm tăng chi phí và khó hỗ trợ | Mỗi lỗi cuối có nguyên nhân, người phụ trách và hướng giải quyết | Số video chờ can thiệp, tuổi ca lâu nhất, số lần xử lý mỗi phiên bản và chi phí trên phút nội dung sẵn sàng |

[ĐX] Đếm theo phiên bản video, loại các lần gửi yêu cầu lặp khi tính kết quả cuối. Đo theo nhóm cùng kỳ tải lên, ghi rõ thời điểm chốt số liệu, tách hủy chủ động khỏi lỗi. Không loại các trường hợp chưa xong khỏi báo cáo tồn. Chưa có đường cơ sở để cam kết thời gian. Cấp quyền sai và xuất bản sai điều kiện là vi phạm quy tắc dù chỉ xảy ra một lần.

### 2.2. Từ điển nghiệp vụ

| Khái niệm | Nghĩa sử dụng trong tài liệu |
|---|---|
| Khóa học | Đơn vị được biên soạn, duyệt, xuất bản và đăng ký học. [ĐX] Có một giảng viên sở hữu |
| Chương, bài học | Chương nhóm các bài theo thứ tự. Bài là đơn vị xem và ghi nhận tiến độ. [ĐX] Một bài video có một video chính và có thể kèm nhiều tài liệu |
| Phiên tải lên | Một lần hệ thống cho phép tải một tệp cụ thể vào bài. Có thể gồm nhiều lần kết nối lại |
| Phiên bản nguồn | Một bản nội dung giảng viên cung cấp. Thay tệp tạo bản nguồn mới. Thử xử lý lại cùng bản giữ nguyên danh tính |
| Bản phát | Một biến thể chất lượng của cùng bản nguồn. Chuyển chất lượng không tạo bài hay tiến độ mới |
| Đã tải lên | Hệ thống xác nhận đã nhận đúng và đủ tệp. Chưa kết luận tệp giải mã hoặc phát được |
| Sẵn sàng | Đã kiểm tra nguồn, có đủ bản phát theo chính sách chất lượng và đã xác nhận bộ kết quả dùng được |
| Đăng ký học | Quan hệ học viên với khóa học. Khác với đăng ký tài khoản. Quyền học thực tế còn phụ thuộc trạng thái tài khoản và nội dung |
| Vị trí tiếp tục, hoàn thành | Vị trí là mốc thời gian đã lưu. Hoàn thành là kết quả của bài. Xem lại không mặc nhiên hủy hoàn thành |
| DLQ | Nơi cách ly yêu cầu xử lý không thể tiếp tục tự động để vận hành điều tra. Một ca có thể có nhiều lần thử |

### 2.3. Quy tắc nghiệp vụ và điều kiện chấp nhận

| ID | Nguồn | Quy tắc | Kiểm chứng |
|---|---|---|---|
| BR01 | YC | Chỉ giảng viên sở hữu khóa học được tải video cho bài thuộc khóa đó | Giảng viên khác hoặc quản trị viên chỉ có quyền quản trị bị từ chối kể cả khi biết mã bài |
| BR02 | YC | Video lớn đi trực tiếp tới nơi lưu trữ, có thể tiếp tục sau mất kết nối. Việc xử lý diễn ra nền | Thử ngắt kết nối, tiếp tục và lưu một bài khác khi video đang xử lý |
| BR03 | YC | Chỉ xác nhận đã tải sau khi kiểm tra tệp. Chỉ xuất bản khi mọi video trong bản phát hành đã xử lý thành công | Tệp thiếu dữ liệu không được đưa đi xử lý. Một video còn chờ phải chặn xuất bản và chỉ rõ bài |
| BR04 | YC | Tạo nhiều chất lượng 360p, 480p, 720p khi nguồn cho phép. Không nâng độ phân giải vượt nguồn. 1080p tùy cấu hình | Nguồn 720p chuẩn có ba mức yêu cầu. Nguồn 480p không bị buộc tạo 720p |
| BR05 | YC | Không tạo kết quả nghiệp vụ trùng khi nhận nhiều lần cùng một sự kiện. Các bên phải thống nhất trạng thái | Gửi sự kiện hai lần và gửi sự kiện cũ sau thành công. Chỉ một bộ kết quả hiện hành, trạng thái không lùi |
| BR06 | YC | Có thử lại khi lỗi và cách ly lỗi để can thiệp | Mô phỏng lỗi tạm thời rồi phục hồi và lỗi kéo dài đến khi hết lượt thử |
| BR07 | YC | Chỉ học viên được cấp quyền khóa học mới được xem video của khóa đó | Thử mở bài hoặc dùng liên kết nội dung của khóa khác bằng tài khoản chưa đăng ký |
| BR08 | YC | Xóa video phải dọn các tệp liên quan | Kiểm kê nguồn, các bản phát, danh sách phát, ảnh và tệp tạm sau khi dọn. Không ảnh hưởng bản khác |
| BR09 | ĐX | Chỉ gửi duyệt bản có tiêu đề, mô tả, danh mục, ít nhất một chương và mỗi chương có bài hợp lệ. Tài liệu đính kèm phải qua kiểm tra | Trả danh sách vị trí cần sửa trong một lần, giữ bản nháp |
| BR10 | ĐX | Quản trị viên độc lập duyệt đúng bản đã gửi. Giảng viên sở hữu xuất bản bản được duyệt. Sửa nội dung sau duyệt phải duyệt lại | Thử thay video sau duyệt rồi xuất bản theo phê duyệt cũ, hệ thống phải chặn |
| BR11 | ĐX | Một người có tối đa một đăng ký cho mỗi khóa. Chỉ tài khoản hoạt động, đăng ký còn hiệu lực, khóa đang xuất bản và bài thuộc bản công khai mới được học | Gửi đăng ký hai lần vẫn có một mục trong thư viện. Khóa tài khoản thì lần xin phát mới bị từ chối |
| BR12 | ĐX | Học viên chủ động đánh dấu hoàn thành. Giữ riêng vị trí theo người, bài và bản video. Kết quả đồng bộ cũ không ghi đè lần học mới | Tua ngược có chủ ý được ghi nhận. Dữ liệu đến muộn từ phiên cũ bị bỏ qua |
| BR13 | ĐX | Tệp hỏng cần thay nguồn. Lỗi tạm thời được thử lại có giới hạn. Hết lượt vào DLQ. Ca đã hủy hoặc bị thay không được phục hồi bởi kết quả đến muộn | Hủy trong khi xử lý, để kết quả cũ đến sau. Bài không nhận kết quả đó |
| BR14 | ĐX | Không xóa trực tiếp video đang phục vụ bản công khai hoặc bản đang duyệt. Ngừng sử dụng trước, thu hồi truy cập rồi theo dõi dọn dẹp | Khi dọn thất bại, video vẫn bị ẩn và ca dọn còn mở |
| BR15 | ĐX | Mọi quyết định duyệt, khóa, gỡ, xóa và chạy lại thủ công phải lưu người thao tác, đối tượng, thời điểm, lý do và kết quả | Quản trị viên khác có thể truy lại diễn biến theo mã đối tượng |
| BR16 | ĐX | Việc gửi thông báo thất bại không đảo ngược kết quả xử lý. Chỉ hiển thị một thông báo cho cùng mốc của cùng lần xử lý logic | Phát lại sự kiện thành công không tạo thêm thông báo. Người dùng vẫn xem được trạng thái khi thông báo lỗi |

**Các trường hợp dễ hiểu sai**

- [ĐX] Nguồn chuẩn 480p cần đủ 360p và 480p. Nếu thiếu một mức bắt buộc thì chưa sẵn sàng. Nguồn dưới 360p tạm đề xuất yêu cầu thay tệp. Cần chốt cách xử lý video dọc và nguồn độ phân giải thấp tại CH4.
- [ĐX] Bản đã xuất bản tiếp tục phục vụ trong khi giảng viên sửa bản nháp. Nếu thay video, chỉ chuyển sang bản mới sau khi duyệt và xuất bản lại. Giữ lịch sử hoàn thành, mở video thay thế từ đầu và ghi chú bài đã cập nhật.
- [ĐX] Gỡ khóa vì vi phạm chặn truy cập mới của cả người đã đăng ký và giữ lịch sử. Cần phân biệt với chỉ ngừng nhận học viên mới. Thời gian thu hồi phiên đang phát còn mở tại CH3.
- [ĐX] Thông báo “đã nhận tệp” không thay cho “đã xử lý xong”. Hiển thị nguyên nhân dễ hiểu, bước kế tiếp và mã hỗ trợ khi cần. Không hiển thị nhật ký nội bộ cho học viên hoặc giảng viên.

## 3. Phân tích bên liên quan và tác nhân

| Tác nhân | Mục tiêu | Quyền và chức năng | Luồng chính | Giới hạn |
|---|---|---|---|---|
| Khách (Guest) | Chọn khóa và tạo tài khoản | Xem danh mục, mô tả, đề cương công khai, đăng ký, đăng nhập, khôi phục truy cập | UC01–03 | Không xem tệp, tiến độ, bản nháp hoặc dữ liệu thành viên |
| Học viên (Student) | Học liên tục và biết phần còn lại | Quản lý hồ sơ cá nhân, đăng ký khóa, mở thư viện, xem bài, tài liệu, lưu tiến độ và xác nhận hoàn thành | UC01–03, UC13–16, UC20 | Chỉ dữ liệu của mình và nội dung được cấp quyền. Không tự cấp quyền qua liên kết |
| Giảng viên (Instructor) | Chuẩn bị, kiểm tra và phát hành khóa | Soạn khóa, quản lý chương, bài, nguồn, tài liệu, xem trước, khắc phục lỗi, gửi duyệt và xuất bản theo BR10 | UC04–12, UC19–20 | Không sửa khóa khác, tự duyệt hay xem chi tiết lỗi hạ tầng |
| Quản trị viên (Admin) | Bảo đảm chất lượng và tính liên tục | Quản lý tài khoản, quyền, danh mục, duyệt, gỡ, tra cứu công việc, xử lý ca lỗi và xem báo cáo | UC11–12, UC17–19 | [ĐX] Tách quyền duyệt và vận hành. Quyền quản trị không mặc nhiên cho phép tải nguồn hay sửa tiến độ |
| Hệ thống (System) | Xử lý tự động đúng nội dung và phục hồi có kiểm soát | Xác nhận tệp, xử lý, theo dõi, thử lại, cách ly, thông báo, dọn tệp | UC06–10, UC15, UC18–20 | Chỉ thực hiện trên đối tượng hợp lệ. Không tự phê duyệt hoặc cấp quyền học khi xử lý xong |

[ĐX] Một người có thể vừa học vừa dạy. Quyền kiểm tra theo hành động và đối tượng. Xem trước của chủ khóa hoặc người được giao duyệt là luồng riêng, không tạo đăng ký hay tiến độ học. Người có nhiều vai trò vẫn không được tự duyệt khóa mình sở hữu.

| Bên liên quan | Quyết định cần chịu trách nhiệm | Bằng chứng cần thu thập |
|---|---|---|
| Chủ sản phẩm và kinh doanh | Mô hình ghi danh, giới hạn chi phí, chính sách gỡ khóa | Nhóm người học mục tiêu, nhu cầu xem, ngân sách theo giờ nội dung |
| Đại diện giảng viên | Mức chấp nhận chờ, nhu cầu sửa khóa đã phát hành | Tệp mẫu, thời lượng, cách quay màn hình, tốc độ mạng và tình huống tải lại |
| Đại diện học viên | Tiêu chí hoàn thành và trải nghiệm tiếp tục học | Thử nghiệm chuyển thiết bị, mạng yếu và khả năng đọc chữ trên video |
| Kiểm duyệt và hỗ trợ | Điều kiện duyệt, lý do trả lại, quy trình khiếu nại | Danh sách kiểm, các tình huống gỡ khẩn cấp, mẫu yêu cầu hỗ trợ |
| Vận hành và phụ trách dữ liệu | Ngưỡng can thiệp, lưu giữ, quyền truy cập và xóa | Khối lượng cao điểm, trách nhiệm trực ca, yêu cầu lưu nguồn và nhật ký |

## 4. Quy trình nghiệp vụ

### 4.1. A · Soạn, kiểm duyệt và phát hành

```mermaid
flowchart TD
  A[Giảng viên tạo bản nháp] --> B[Soạn chương và bài]
  B --> C[Tải video và tài liệu]
  C --> D[Hệ thống xử lý nền]
  D --> E{Đủ điều kiện gửi duyệt?}
  E -->|Thiếu hoặc lỗi| F[Chỉ rõ bài và việc cần làm]
  F --> B
  E -->|Có| G[Giảng viên gửi bản cụ thể]
  G --> H{Quản trị viên duyệt?}
  H -->|Trả lại kèm lý do| B
  H -->|Đồng ý| I[Giảng viên yêu cầu xuất bản]
  I --> J{Đúng bản và còn đủ điều kiện?}
  J -->|Không| F
  J -->|Có| K[Phát hành bản đã duyệt]
  K --> L[Học viên đăng ký và học]
  K -->|Tạo bản sửa| B
```

[ĐX] Bản nháp cho phép thiếu nội dung. Đang duyệt thì khóa chỉnh sửa bản đã gửi, giảng viên có thể rút để sửa. Người duyệt xem trước từng bài, kiểm tra mô tả khớp nội dung, khả năng phát, tài liệu và tiêu chí nội dung do chủ sản phẩm ban hành. Trả lại phải nêu bài và lý do. Khi xuất bản, kiểm tra lại quyền sở hữu, phê duyệt và toàn bộ điều kiện. Nếu bất kỳ mục nào lỗi, giữ nguyên bản công khai trước đó.

| Trạng thái bản biên soạn | Ai có thể hành động | Kết quả |
|---|---|---|
| Nháp hoặc bị trả lại | Chủ khóa chỉnh sửa và gửi | Đang duyệt nếu qua BR09 |
| Đang duyệt | Chủ khóa rút, người duyệt chấp nhận hoặc trả lại | Nháp, đã duyệt hoặc bị trả lại |
| Đã duyệt | Chủ khóa xuất bản hoặc sửa | Đang xuất bản nếu qua BR03 và BR10, sửa thì quay về nháp |
| Đang xuất bản | Chủ khóa tạo bản sửa, quản trị viên gỡ có lý do | Bản cũ vẫn hoạt động tới khi thay thế hoặc bị gỡ |
| Đã gỡ | Người có quyền kiểm duyệt xem xét lại | Không tự khôi phục. Phải giải quyết lý do gỡ và qua duyệt lại |

### 4.2. B · Tiếp nhận và xử lý video

```mermaid
flowchart TD
  A[Yêu cầu tải cho một bài] --> B{Đúng chủ và được sửa?}
  B -->|Không| C[Từ chối và giữ nguyên bài]
  B -->|Có| D[Cấp phiên tải trực tiếp]
  D --> E[Gửi các phần của tệp]
  E -->|Mất kết nối| F[Đối chiếu phần đã nhận]
  F -->|Còn hạn và đúng tệp| E
  F -->|Hết hạn hoặc đổi tệp| D
  E -->|Gửi xong| G{Xác nhận đủ và đúng tệp?}
  G -->|Thiếu phần còn gửi được| F
  G -->|Có| H[Ghi nhận đã tải và thông báo]
  H --> I[Tiếp nhận sự kiện hợp lệ vào hàng chờ]
  I --> J[Kiểm tra nguồn và đọc thông tin video]
  J -->|Hỏng hoặc không hỗ trợ| K[Yêu cầu thay nguồn]
  J -->|Hợp lệ| L[Chuyển mã và tạo ảnh đại diện]
  L --> M[Kiểm tra bản phát và lưu thông tin]
  M -->|Đạt và còn hiệu lực| N[Sẵn sàng và báo giảng viên]
  J -->|Lỗi tạm thời| O{Còn lượt thử?}
  L -->|Lỗi xử lý| O
  M -->|Thiếu kết quả| O
  O -->|Có| I
  O -->|Không| P[Cách ly vào DLQ và báo lỗi]
  P --> Q[Vận hành điều tra và quyết định]
```

**Các điểm bàn giao**

1. Giảng viên chọn bài và tệp. Hệ thống xác minh quyền, chính sách tệp và cấp phiên. Màn hình cho biết phần đã nhận, có thể tiếp tục hay phải bắt đầu lại. Không dùng phần trăm tải lên để biểu thị tiến độ xử lý.
2. Nơi lưu trữ phát sự kiện khi tệp hoàn tất. Xác nhận từ trình duyệt và sự kiện có thể đến theo bất kỳ thứ tự nào. Hệ thống đối chiếu với phiên đã cấp trước khi ghi nhận đã tải. Nếu trình duyệt đóng sau khi gửi đủ, hệ thống vẫn phải kiểm tra và tiếp tục.
3. Hệ thống đưa bản hợp lệ vào hàng chờ. Giảng viên có thể rời màn hình, soạn bài khác và quay lại xem trạng thái. Hệ thống kiểm tra định dạng thực, khả năng đọc, thời lượng, kích thước hình và âm thanh nếu có. Tạo các mức chất lượng, ảnh đại diện và bộ phát trực tuyến. Chỉ gắn kết quả đã kiểm tra vào đúng bản.
4. Người dùng nhận kết quả cuối cùng kèm hành động cụ thể. Vận hành thấy lịch sử lần thử, nguyên nhân và tuổi ca. Nếu sự kiện bị thiếu, hệ thống đối chiếu các phiên quá hạn chờ với dữ liệu thực tế và tiếp tục đúng một lần về mặt kết quả.

| Tình huống | Xử lý nghiệp vụ đề xuất | Người chịu trách nhiệm |
|---|---|---|
| Mất mạng, sau đó chọn nhầm tệp cùng tên | Kiểm tra danh tính tệp, không ghép phần của hai nguồn. Cho chọn lại hoặc mở phiên mới | Giảng viên |
| Sự kiện lặp, đến muộn hoặc không khớp phiên | Bỏ qua bản lặp hoặc cũ, ghi nhận bất thường nếu sai đối tượng, không ghi đè bản mới | Hệ thống |
| Nguồn hỏng hoặc bị từ chối vì an toàn | Không phát, không lặp vô ích. Thông báo thay nguồn hoặc liên hệ hỗ trợ theo loại lỗi | Giảng viên và hỗ trợ |
| Mất tiến trình xử lý, lỗi lưu kết quả | Thu hồi lần thử bị kẹt, thử lại có giới hạn. Không để lộ bản phát dở dang | Hệ thống |
| Hết số lần tự thử | Ngừng thử, tạo ca DLQ, báo giảng viên đang cần hỗ trợ. Chỉ chạy lại khi còn đúng nguồn và đã xử lý nguyên nhân | Vận hành |
| Bản bị hủy hoặc thay trong khi chờ | Chặn gắn kết quả cũ, dọn tệp không còn được sử dụng và giữ lịch sử | Hệ thống |

### 4.3. C · Đăng ký và học

```mermaid
flowchart TD
  A[Xem đề cương công khai] --> B[Đăng nhập và đăng ký khóa]
  B --> C[Mở khóa từ thư viện]
  C --> D{Còn quyền với bài này?}
  D -->|Không| E[Từ chối và hướng dẫn]
  D -->|Có| F[Mở bài và tìm vị trí đã lưu]
  F --> G[Phát video hoặc đọc tài liệu]
  G --> H[Lưu vị trí khi học]
  H -->|Rời bài rồi quay lại| C
  H -->|Xác nhận hoàn thành| I[Cập nhật kết quả bài và khóa]
  I --> J[Học bài tiếp hoặc xem lại]
```

[ĐX] Học viên có thể học không theo thứ tự. Lưu định kỳ, khi tạm dừng và khi rời bài nếu kết nối cho phép. Khi chưa đồng bộ, hiển thị trạng thái chờ lưu. Thiết bị khác chỉ tiếp tục từ mốc đã xác nhận. Nếu vị trí thuộc video đã thay, bắt đầu bản mới từ đầu. Khi hết quyền, từ chối lần mở tiếp theo và không xóa lịch sử.

[ĐX] Tiến độ khóa = số bài hiện hành đã hoàn thành / tổng số bài hiện hành × 100%. Mỗi bài tính một lần. Ví dụ hoàn thành 3/4 bài được 75%. Khi bổ sung một bài, kết quả là 3/5 hay 60%, kèm thông tin khóa đã cập nhật. Không tính tài liệu đính kèm như bài riêng. Khóa rỗng không đủ điều kiện xuất bản.

### 4.4. D · Kiểm duyệt và vận hành

1. Quản trị viên chọn danh sách chờ duyệt, tài khoản bị báo cáo hoặc nhóm video tồn đọng. Phân biệt lỗi một tệp với lỗi hàng loạt bằng thời điểm, loại lỗi và số khóa bị ảnh hưởng.
2. Kiểm tra quyền thao tác, trạng thái hiện tại, bản nội dung và lịch sử. Khi nghi ngờ nội dung vi phạm, người kiểm duyệt có thể gỡ có lý do. Với lỗi xử lý diện rộng, vận hành tạm ngừng chạy lại hàng loạt, ưu tiên khôi phục nguyên nhân chung.
3. Ghi quyết định, thông báo bên bị ảnh hưởng và theo dõi tới khi có kết quả. Chỉ đóng ca khi đã phục hồi, xác định phải thay nguồn và bàn giao, hoặc hủy có lý do. Nếu chạy lại thất bại, giữ lịch sử và mở lại ca.
4. Đối chiếu số tồn đầu kỳ + ca mới + ca mở lại − ca đóng với số tồn cuối kỳ. Báo cáo riêng các khóa bị chặn xuất bản, lỗi lặp và ca chưa có người nhận.

## 5. Đặc tả use case

Mỗi dòng là một use case. Cột luồng chính đọc theo thứ tự từ trái sang phải trong ô. Nhánh thay thế là kết quả hợp lệ khác. Ngoại lệ mô tả cách bảo toàn dữ liệu hoặc khôi phục. Mọi thao tác giới hạn quyền phải kiểm tra lại quyền khi thực hiện, kể cả với màn hình đã mở trước đó.

### 5.1. Tài khoản và tìm khóa

| ID · Tên | Tác nhân | Tiền điều kiện | Kích hoạt | Luồng chính | Thay thế | Ngoại lệ | Hậu điều kiện | Quy tắc |
|---|---|---|---|---|---|---|---|---|
| UC01 · Tạo tài khoản | Khách | Chưa đăng nhập | Chọn đăng ký | Nhập thông tin → kiểm tra → xác minh liên hệ → kích hoạt quyền học viên | Gửi lại xác minh còn hiệu lực | Dữ liệu sai cho sửa, liên hệ đã dùng thì hướng dẫn đăng nhập hoặc khôi phục, không tạo trùng | Có một tài khoản, chưa tự có quyền dạy | BR01, BR11 |
| UC02 · Truy cập và quản lý hồ sơ | Người dùng | Có tài khoản | Đăng nhập, quên mật khẩu hoặc sửa hồ sơ | Xác thực → kiểm tra trạng thái → mở khu vực cá nhân → lưu thông tin hợp lệ | Quên mật khẩu thì xác minh quyền sở hữu, đặt lại rồi đăng nhập. Đăng xuất kết thúc phiên | Xác minh hết hạn hoặc tài khoản bị khóa thì không mở phiên. Không cho tự đổi vai trò | Chỉ hồ sơ của chính người dùng được thay đổi | BR11, BR15 |
| UC03 · Tìm và xem khóa | Khách, học viên | Có thể truy cập danh mục | Chọn danh mục hoặc khóa | Liệt kê bản công khai → mở mô tả và đề cương → hiển thị hành động phù hợp | Đã đăng ký thì mở thư viện, khách được mời đăng nhập | Khóa vừa bị gỡ thì báo không còn khả dụng và không trả nội dung riêng | Người dùng có thể chọn khóa, quyền học không đổi | BR07, BR11 |

### 5.2. Biên soạn và video

| ID · Tên | Tác nhân | Tiền điều kiện | Kích hoạt | Luồng chính | Thay thế | Ngoại lệ | Hậu điều kiện | Quy tắc |
|---|---|---|---|---|---|---|---|---|
| UC04 · Tạo hoặc sửa khóa | Giảng viên | Có quyền dạy | Chọn tạo hoặc sửa | Nhập tiêu đề, mô tả, danh mục → lưu nháp → ghi chủ sở hữu | Khóa đang phát hành thì tạo bản sửa | Không phải chủ hoặc bản đã bị người khác cập nhật thì chặn ghi đè, yêu cầu tải lại | Có bản nháp riêng, chưa thay bản công khai | BR01, BR09–10 |
| UC05 · Quản lý chương, bài và tài liệu | Giảng viên | Có bản nháp thuộc mình | Thêm hoặc sắp xếp nội dung | Tạo chương → tạo bài → sắp thứ tự → đính kèm tài liệu → kiểm tra và lưu | Di chuyển bài trong khóa, gỡ tài liệu hoặc xác nhận xóa chương có bài | Tệp không hợp lệ bị cách ly hoặc từ chối, bài vẫn được lưu nháp. Chặn liên kết bài khác khóa | Cấu trúc mới có thứ tự và trạng thái tài liệu rõ ràng | BR01, BR09, BR14 |
| UC06 · Khởi tạo tải video | Giảng viên | Bài được sửa, đã chọn nguồn | Nhấn tải lên | Kiểm tra chủ khóa, thông tin và giới hạn tệp → cấp phiên cho đúng bài → bắt đầu gửi trực tiếp | Có phiên phù hợp thì đề nghị tiếp tục | Sai quyền, tệp vượt giới hạn hoặc sai loại thì từ chối trước khi truyền | Phiên thuộc đúng người, bài và bản nguồn | BR01–02 |
| UC07 · Tiếp tục và hoàn tất tải | Giảng viên, hệ thống | Có phiên tải | Gửi phần dữ liệu hoặc kết nối lại | Đối chiếu phần đã nhận → gửi phần thiếu → xác nhận tệp → ghi đã tải → thông báo | Đóng trình duyệt sau khi gửi đủ thì hệ thống tự xác nhận qua sự kiện | Hết hạn thì cấp phiên mới sau kiểm tra quyền. Sai tệp hoặc thiếu dữ liệu thì chưa xử lý | Một bản đã xác minh hoặc phiên có hướng xử lý cụ thể | BR02–03, BR05, BR16 |
| UC08 · Xử lý video nền | Hệ thống | Bản nguồn hợp lệ, chưa hủy | Nhận sự kiện hoặc phát hiện bản bị bỏ sót | Đối chiếu phiên → xếp hàng → kiểm tra nguồn → tạo bản phát và ảnh → kiểm tra → ghi sẵn sàng | Nguồn thấp hơn mức cao nhất thì chỉ tạo mức phù hợp. Sự kiện lặp dùng kết quả hiện có | Nguồn hỏng yêu cầu thay, lỗi tạm chuyển UC09, kết quả hết hiệu lực bị bỏ | Một bộ kết quả hợp lệ hoặc trạng thái lỗi có lý do | BR03–06, BR13 |
| UC09 · Phục hồi xử lý | Hệ thống, vận hành | Có lần xử lý lỗi hoặc bị kẹt | Phát hiện lỗi hay quá hạn chờ | Phân loại → ghi lần thử → chờ và thử lại có giới hạn → xác nhận kết quả | Hết lượt thì cách ly, vận hành điều tra và cho chạy lại có lý do | Đã thay nguồn hoặc hủy thì chặn chạy lại. Lỗi không phục hồi chuyển yêu cầu thay tệp | Lịch sử đầy đủ, không có hai kết quả cùng hiệu lực | BR05–06, BR13, BR15 |
| UC10 · Theo dõi và xem trước | Giảng viên, người duyệt | Là chủ khóa hoặc được giao duyệt | Mở chi tiết bài | Kiểm tra quyền → hiển thị mốc xử lý, chất lượng → phát thử khi sẵn sàng | Đang chờ thì cho rời trang và nhận thông báo | Phát thử lỗi thì ghi nhận sự cố, không xác nhận đạt | Biết bài có thể gửi duyệt hay cần sửa, không ghi tiến độ học | BR03–05, BR16 |

### 5.3. Duyệt và xuất bản

| ID · Tên | Tác nhân | Tiền điều kiện | Kích hoạt | Luồng chính | Thay thế | Ngoại lệ | Hậu điều kiện | Quy tắc |
|---|---|---|---|---|---|---|---|---|
| UC11 · Gửi và quyết định duyệt | Giảng viên, người duyệt | Có bản nháp của chủ khóa | Gửi duyệt | Kiểm tra toàn khóa → cố định bản gửi → người duyệt xem từng bài → chấp nhận và ghi lý do | Giảng viên rút trước quyết định hoặc người duyệt trả lại kèm mục cần sửa | Thiếu bài, video chờ hoặc tài liệu lỗi thì liệt kê các mục bị chặn. Từ chối tự duyệt | Một quyết định cho đúng bản hoặc bản chờ sửa. Chưa tự công khai | BR03, BR09–10, BR15 |
| UC12 · Xuất bản hoặc gỡ khóa | Chủ khóa, quản trị viên | Có bản đã duyệt hoặc khóa đang công khai | Chủ khóa phát hành hoặc quản trị viên yêu cầu gỡ | Kiểm tra đúng bản, quyền và trạng thái từng bài → phát hành → cập nhật danh mục và thông báo | Gỡ có lý do thì ẩn khóa, dừng cấp quyền mới và bảo toàn lịch sử | Bản thay đổi sau duyệt hoặc video mất tính sẵn sàng thì chặn phát hành, giữ bản cũ nếu an toàn | Danh mục và quyền truy cập phản ánh cùng quyết định | BR03, BR10–11, BR15–16 |

### 5.4. Học tập

| ID · Tên | Tác nhân | Tiền điều kiện | Kích hoạt | Luồng chính | Thay thế | Ngoại lệ | Hậu điều kiện | Quy tắc |
|---|---|---|---|---|---|---|---|---|
| UC13 · Ghi danh và mở thư viện | Học viên | Đã đăng nhập, tài khoản hoạt động | Chọn đăng ký khóa | Kiểm tra khóa đang mở → ghi danh → hiển thị khóa và danh sách bài trong thư viện | Đã đăng ký thì mở bản ghi cũ | Khóa bị gỡ trong lúc đăng ký thì từ chối, không cấp quyền dở dang | Một đăng ký hợp lệ, tiến độ cũ được giữ | BR07, BR11 |
| UC14 · Xem bài | Học viên | Đã đăng nhập | Chọn bài hoặc mở liên kết | Xác minh quyền theo khóa và bài → mở bản đang phát hành → tìm mốc lưu → phát ở chất lượng phù hợp | Chưa có mốc thì mở đầu bài. Có thể đổi chất lượng hoặc xem tài liệu | Thiếu quyền thì không trả tệp. Video tạm lỗi thì cho thử lại và giữ mốc | Học viên chỉ nhận nội dung được phép | BR04, BR07, BR11–12 |
| UC15 · Lưu và tiếp tục | Học viên, hệ thống | Đang học một bài được phép | Đến kỳ lưu, tạm dừng, thoát hoặc quay lại | Kiểm tra vị trí hợp lệ → lưu mốc theo phiên học → xác nhận → khôi phục trên lần mở sau | Mất mạng thì báo chờ, đồng bộ lại khi có mạng nếu phiên còn hợp lệ | Mốc vượt thời lượng, sai phiên bản hoặc do phiên cũ gửi trễ thì không ghi đè | Mốc đã xác nhận mới nhất có thể dùng trên thiết bị khác | BR07, BR12 |
| UC16 · Hoàn thành và xem lại | Học viên | Đã mở bài có quyền | Nhấn hoàn thành | Kiểm tra bài → ghi hoàn thành → tính lại tỷ lệ → gợi ý bài kế | Bài cuối thì hiển thị kết quả khóa. Nhấn lại hoặc xem lại vẫn giữ kết quả | Bài đã bị gỡ thì tải lại đề cương, không cộng bài cũ | Mỗi bài được tính tối đa một lần | BR11–12 |

### 5.5. Quản trị và dịch vụ hỗ trợ

| ID · Tên | Tác nhân | Tiền điều kiện | Kích hoạt | Luồng chính | Thay thế | Ngoại lệ | Hậu điều kiện | Quy tắc |
|---|---|---|---|---|---|---|---|---|
| UC17 · Quản lý tài khoản và danh mục | Quản trị viên | Có quyền tương ứng | Chọn đối tượng quản lý | Xem hiện trạng → cấp hoặc thu quyền dạy, khóa hoặc mở tài khoản → ghi lý do → kiểm tra kết quả | Với danh mục, tạo, đổi tên hoặc ngừng sử dụng sau khi chuyển khóa liên quan | Chặn tự nâng quyền, xóa danh mục còn dùng hoặc vô hiệu hóa quản trị viên cuối cùng | Quyền mới có hiệu lực cho thao tác tiếp theo, lịch sử còn nguyên | BR01, BR11, BR15 |
| UC18 · Theo dõi và điều phối hỗ trợ | Quản trị viên, vận hành | Có quyền tra cứu | Mở báo cáo hoặc nhận cảnh báo | Lọc theo thời điểm, khóa và loại lỗi → xem tuổi hàng chờ, ca lỗi, DLQ → giao xử lý → xác minh và đóng | Chuyển UC09 khi cần chạy lại, UC12 khi cần gỡ | Thiếu dữ liệu giám sát thì ghi thời điểm cập nhật cuối, không báo số tồn bằng không | Ca có người nhận và trạng thái, báo cáo truy lại được | BR05–06, BR15 |
| UC19 · Hủy tải hoặc xóa video | Giảng viên sở hữu, hệ thống | Có phiên hoặc video thuộc bài được phép sửa | Chọn hủy hoặc xác nhận xóa | Kiểm tra tham chiếu → ngừng sử dụng → hủy phần việc còn lại → dọn toàn bộ tệp liên quan → xác minh | Nếu đang duyệt hoặc công khai thì yêu cầu rút, thay hoặc gỡ bản liên quan trước | Dọn lỗi thì giữ trạng thái chờ dọn, thử lại và chuyển vận hành khi cần | Chặn truy cập và gắn kết quả muộn, chỉ xác nhận xóa xong khi đã kiểm kê | BR01, BR08, BR13–15 |
| UC20 · Thông báo kết quả | Hệ thống, giảng viên, học viên, quản trị viên | Mốc nghiệp vụ đã được ghi nhận | Nhận tệp, xử lý xong, thất bại, duyệt, gỡ hoặc cập nhật khóa | Xác định người nhận → tạo thông báo trong ứng dụng → dẫn đến đối tượng sau kiểm tra quyền | Gửi ca cần can thiệp cho vận hành, chỉ báo học viên về khóa họ đang học | Gửi lỗi thì thử lại riêng, không lặp thông báo hoặc thay đổi kết quả gốc | Người nhận biết kết quả và bước tiếp theo, không lộ dữ liệu riêng | BR07, BR15–16 |

### 5.6. Truy vết và tình huống nghiệm thu nghiệp vụ

| Mục tiêu | Use case | Tình huống kiểm chứng | Kết quả cần quan sát |
|---|---|---|---|
| BG1 | UC04–07 | Ngắt mạng sau khi hệ thống đã xác nhận nhiều phần, kết nối lại với cùng tệp trong hạn | Không gửi lại phần đã xác nhận. Chỉ một bản nguồn được gắn đúng bài |
| BG2 | UC07–10, UC20 | Đóng trình duyệt ngay sau khi truyền đủ, sự kiện đến hai lần | Một thông báo nhận tệp, một kết quả cuối. Mở lại thấy đúng trạng thái và các mức chất lượng |
| BG3 | UC05, UC08, UC14–15 | Nhiều giảng viên gửi video dài khi học viên đang phát bài khác | Vẫn lưu nháp, phát và lưu tiến độ được. Đo mức suy giảm để đặt ngưỡng ở giai đoạn sau |
| BG4 | UC10–12 | Khóa có hai bài, một video vẫn đang chờ. Sau đó thay video đã duyệt trước khi xuất bản | Lần đầu chỉ rõ bài bị chặn. Lần sau không cho dùng quyết định cũ. Bản công khai trước đó được giữ |
| BG5 | UC01–03, UC13–17 | A lưu ở 12 phút 30 giây, mở trên máy khác. B chưa ghi danh dùng liên kết của A. Quản trị viên khóa A | A tiếp tục ở mốc đã lưu, B không nhận nội dung. Sau khi khóa, A không được cấp lượt phát mới |
| BG6 | UC08–09, UC18–20 | Lỗi lặp đến DLQ, hai người yêu cầu chạy lại, chủ khóa hủy trước khi có kết quả | Chỉ một lần chạy lại được chấp nhận, không gắn kết quả sau hủy, dọn đúng tệp và giữ lịch sử |

## Kết thúc Phase 1 · Biên bản đề nghị xác nhận

**Kết quả** — Đã mô tả 6 mục tiêu có cách đo, 5 tác nhân, 4 quy trình, 16 quy tắc và 20 use case. Rủi ro nghiệp vụ lớn nhất là phát hành sai bản, cấp quyền sai và buộc người dùng tải lại khi chỉ cần phục hồi xử lý.

**Quyết định theo đề bài** — Giữ luồng tải trực tiếp có phục hồi, xử lý nền theo sự kiện, nhiều mức chất lượng phù hợp nguồn, chống kết quả trùng, thử lại và DLQ. Tách quyền sở hữu khóa, điều kiện sẵn sàng video và quyền học. Xóa phải bao gồm các tệp liên quan. Đây là các ràng buộc dùng cho giai đoạn thiết kế tiếp theo.

**Đề xuất cần duyệt** — Các lựa chọn trong cột giữa là giả định làm việc, chưa phải chính sách đã ban hành.

| ID | Giả định đang dùng | Vấn đề cần làm rõ và ảnh hưởng |
|---|---|---|
| CH1 | Ghi danh miễn phí, tự đăng ký, không hết hạn khi khóa còn mở. Không xem thử bài riêng tư | Có khóa theo lời mời, ngày hết hạn hay bài miễn phí xem trước không? Thay đổi điều kiện truy cập |
| CH2 | Một chủ khóa, quản trị viên cấp quyền dạy và duyệt độc lập, giảng viên bấm xuất bản | Có đồng giảng viên hoặc tự xuất bản ngay khi duyệt không? Ảnh hưởng phân quyền và lịch sử duyệt |
| CH3 | Bản sửa tách khỏi bản đang học. Gỡ vi phạm chặn lượt phát mới của mọi học viên | Có cần chế độ chỉ đóng ghi danh? Phiên đang xem phải dừng trong bao lâu? Ảnh hưởng quyền lợi học viên |
| CH4 | Bài có một video chính và tài liệu tùy chọn. Không nâng chất lượng. Tạm từ chối nguồn dưới 360p | Có bài chỉ gồm tài liệu, video dọc, video không tiếng không? Giới hạn dung lượng, thời lượng, loại tệp và thời gian giữ phiên là bao nhiêu? |
| CH5 | Học tự do, tự đánh dấu hoàn thành, giữ kết quả khi thay video và tính theo đề cương hiện hành | Có yêu cầu tỷ lệ xem tối thiểu, học tuần tự hoặc học lại nội dung thay thế không? |
| CH6 | Thông báo trong ứng dụng. Vận hành xử lý DLQ, người duyệt xử lý vi phạm. Chưa ấn định hạn xử lý hay xóa | Ai trực ca, khi nào chuyển cấp, cần giữ nguồn, tệp tạm và lịch sử bao lâu? Có cần email ngay không? |
| CH7 | Chưa có số liệu tải hoặc ngân sách được xác nhận | Cần vùng phục vụ, số video mỗi tháng, phân bố thời lượng và dung lượng, đỉnh tải đồng thời, giờ xem, ngân sách và thời gian chờ chấp nhận được để định lượng chi phí và chất lượng dịch vụ |

**Ưu tiên xác nhận** — CH1–CH5 ảnh hưởng trực tiếp đến phạm vi tính năng. CH6–CH7 có thể giữ mở với người phụ trách và kế hoạch thu thập dữ liệu. Đề xuất lấy mẫu nguồn từ giảng viên, quan sát một buổi học qua hai thiết bị và thử quy trình trả lại khóa với người duyệt trước khi chốt các giới hạn.

**Điểm dừng** — Chờ chủ sản phẩm xác nhận Phase 1 hoặc ghi các thay đổi theo mã CH. Phase 2 sẽ đặc tả tính năng và xác định MVP sau khi có xác nhận.
