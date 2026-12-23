import ConfirmDialog from '../../common/ConfirmDialog';

const AdminConfirmDialog = ({
  variant = 'danger',
  cancelText = 'Hủy',
  ...props
}) => (
  <ConfirmDialog
    variant={variant}
    cancelText={cancelText}
    {...props}
  />
);

export default AdminConfirmDialog;
